import { ApiError, type ApiIssue } from "@/data/api/errors";
import type { ApiClient, SaveOptions } from "@/data/api/types";
import {
	type Challenge,
	challengeSchema,
	newChallengeSchema,
} from "@/data/schemas/challenge";
import type { ContentStatus } from "@/data/schemas/common";
import {
	internalConfigSchema,
	workoutConfigSchema,
} from "@/data/schemas/config";
import {
	type MediaFile,
	mediaFileSchema,
	mediaUploadResultSchema,
} from "@/data/schemas/media";
import {
	newWorkoutSchema,
	type Workout,
	workoutSchema,
} from "@/data/schemas/workout";
import { challengeIssues } from "@/domain/challengeRules";
import { extensionOf } from "@/domain/mediaRules";
import { statusMoveProblem, wasShown } from "@/domain/statusRules";
import { slugify } from "@/domain/text";
import { statusChangeFrom, workoutIssues } from "@/domain/workoutRules";
import { badgesArea } from "./badges";
import { cacheApi } from "./cache";
import { internalConfigFixture, workoutConfigFixture } from "./configFixtures";
import { mockControls } from "./controls";
import { UNKNOWN_FIELD } from "./fixtures";
import { copy, createKernel, type MockApiOptions } from "./kernel";
import { placeholderAudio, placeholderImage, toDataUrl } from "./mediaUrls";
import { messagesApi } from "./messages";
import { offersApi } from "./offers";
import { planningApi } from "./planning";
import { planSectionsApi } from "./planSections";
import { settingsApi } from "./settings";
import { usersApi } from "./users";

// An in-process ApiClient: no network, no service worker. It implements the
// TARGET contract (statuses, etags and 409s, validation with field paths),
// which makes it the executable specification for docs/BACKEND-SCOPE.md.
//
// This file holds the core areas (config, challenges, workouts, media). The
// others are modules of their own, composed at the bottom.

/** Special needs released apps never knew (the backend's SPECIAL_NEED_IDS_NEW_TO_APPS). */
const NEW_TO_APPS: readonly string[] = ["pregnancysafe"];

export type { MockApiOptions } from "./kernel";

const AUDIO = new Set(["m4a", "mp3", "wav"]);
const IMAGE = new Set(["webp", "png", "jpg", "jpeg", "gif", "svg"]);
const MIME: Record<string, string> = {
	webp: "image/webp",
	png: "image/png",
	jpg: "image/jpeg",
	jpeg: "image/jpeg",
	gif: "image/gif",
	svg: "image/svg+xml",
};
/** Larger uploads are listed but not kept across a reload. */
const KEEP_UPLOAD_BYTES = 400 * 1024;

export function createMockApi(options: MockApiOptions = {}): ApiClient {
	const kernel = createKernel(options);
	const {
		now,
		persist,
		latency,
		reading,
		takeFailure,
		takeConcurrentChange,
		checkEtag,
		reject,
		store,
		freeId,
	} = kernel;

	const challenges = kernel.table<Challenge>(
		"challenges",
		() => kernel.seed().challenges,
		(challenge) => challenge.id,
	);
	const workouts = kernel.table<Workout>(
		"workouts",
		() => kernel.seed().workouts,
		(workout) => workout.id,
	);
	const media = kernel.table<MediaFile>(
		"media",
		() => kernel.seed().media,
		(file) => file.path,
	);
	const badges = badgesArea(kernel, {
		workouts: () => [...workouts.values()],
		challenges: () => [...challenges.values()],
	});
	/** Uploaded files small enough to keep, as data: addresses. */
	const uploadSlot = kernel.slot<Record<string, string>>(
		"uploads",
		() => ({}),
		true,
	);
	const uploads = new Map(Object.entries(uploadSlot.get()));
	const promoted = kernel.slot<string | null>(
		"promotedChallengeId",
		() => internalConfigFixture.promotedChallengeId,
	);

	const challengeChange = {
		otherField: (stored: Challenge) => {
			stored.title = `${stored.title} (zmienione przez innego admina)`;
		},
		sameFields: (stored: Challenge, incoming: Challenge) => {
			const spare = [...workouts.keys()];
			for (const path of stored.paths) {
				const incomingPath = incoming.paths.find(
					(p) => p.pathId === path.pathId,
				);
				for (const day of path.days) {
					const theirs = incomingPath?.days.find(
						(d) => d.dayIndex === day.dayIndex,
					);
					if (!theirs || sameList(theirs.workoutIds, day.workoutIds)) continue;
					const extra = spare.find(
						(id) =>
							!day.workoutIds.includes(id) && !theirs.workoutIds.includes(id),
					);
					if (extra) day.workoutIds.push(extra);
				}
			}
		},
	};

	const workoutChange = {
		otherField: (stored: Workout) => {
			stored.internalTitle = "zmienione przez innego admina";
		},
		sameFields: (stored: Workout, incoming: Workout) => {
			const target = stored as Record<string, unknown>;
			const theirs = incoming as Record<string, unknown>;
			for (const key of Object.keys(theirs)) {
				if (key === "etag" || key === "updatedAtUtc") continue;
				if (JSON.stringify(theirs[key]) === JSON.stringify(target[key]))
					continue;
				const value = target[key];
				if (typeof value === "string") target[key] = `${value} (inny admin)`;
				else if (typeof value === "number") target[key] = value + 5;
				else if (typeof value === "boolean") target[key] = !theirs[key];
			}
		},
	};

	/** The mark the backend keeps: the app has shown it, now or before. */
	function shownBefore(
		stored: { status: ContentStatus; wasPublic?: boolean } | undefined,
		incoming: { status: ContentStatus },
	): boolean {
		return (
			(stored ? wasShown(stored) : false) ||
			wasShown({ status: incoming.status })
		);
	}

	function workoutProblems(
		incoming: Workout,
		stored: Workout | undefined,
	): ApiIssue[] {
		const issues = workoutIssues(incoming, workoutConfigFixture, {
			badgeIds: badges.assignableIds(),
			// As the backend's status route: taking a published workout down
			// needs no film or recording.
			statusChangeFrom: statusChangeFrom(stored, incoming),
		});

		// As the backend (SPECIAL_NEED_IDS_NEW_TO_APPS there): a special need
		// no released app knows is not a training type, so a workout with only
		// that has none. "Bez skakania" still counts.
		const complete =
			incoming.status !== "draft" && incoming.status !== "deleted";
		if (
			complete &&
			incoming.trainingTypeIds.length > 0 &&
			incoming.trainingTypeIds.every((id) => NEW_TO_APPS.includes(id))
		) {
			issues.push({
				path: "trainingTypeIds",
				message: "Wybierz przynajmniej jeden typ treningu",
			});
		}

		if (incoming.videoUrl) {
			// A workout in the bin does not hold its film any more.
			const twin = [...workouts.values()].find(
				(w) =>
					w.id !== incoming.id &&
					w.status !== "deleted" &&
					w.videoUrl === incoming.videoUrl,
			);
			if (twin) {
				issues.push({
					path: "videoUrl",
					message: `Ten film jest już w katalogu jako „${twin.title}” (${twin.id})`,
				});
			}
		}
		if (stored?.status === "deleted" && incoming.status === "deleted") {
			issues.push({
				path: "status",
				message: "Usunięty trening można tylko przywrócić",
			});
		}
		const usedBy = (statuses: readonly string[]) =>
			[...challenges.values()].filter(
				(c) =>
					statuses.includes(c.status) &&
					c.paths.some((p) =>
						p.days.some((d) => d.workoutIds.includes(incoming.id)),
					),
			);
		const names = (list: Challenge[]) =>
			list.map((c) => `${c.title} (${c.id})`).join(", ");
		if (incoming.status === "deleted" && stored?.status !== "deleted") {
			const users = usedBy(["draft", "hidden", "published"]);
			if (users.length) {
				issues.push({
					path: "status",
					message: `Trening jest używany w wyzwaniach: ${names(users)}`,
				});
			}
		}
		// As the backend: a draft means "not published yet".
		const move = statusMoveProblem(stored, incoming.status, "workout");
		if (move) issues.push({ path: "status", message: move });
		return issues;
	}

	function challengeProblems(
		incoming: Challenge,
		stored: Challenge | undefined,
	): ApiIssue[] {
		const issues = challengeIssues(incoming, workoutConfigFixture, {
			workoutStatus: new Map(
				[...workouts.values()].map((w) => [w.id, w.status]),
			),
			badgeIds: badges.assignableIds(),
			challengeIds: new Set(challenges.keys()),
			ownId: incoming.id,
			promotedChallengeId: promoted.get(),
			// A new challenge's fresh id is not here yet, so it counts as new.
			storedSubtitles: new Map(
				[...challenges.values()].map((c) => [c.id, c.subtitle]),
			),
		});
		if (stored?.status === "deleted" && incoming.status === "deleted") {
			issues.push({
				path: "status",
				message: "Usunięte wyzwanie można tylko przywrócić",
			});
		}
		// As the backend: a draft means "not published yet".
		const move = statusMoveProblem(stored, incoming.status, "challenge");
		if (move) issues.push({ path: "status", message: move });
		return issues;
	}

	const internalConfig = () =>
		internalConfigSchema.parse({
			...copy(internalConfigFixture),
			promotedChallengeId: promoted.get(),
		});

	return {
		config: {
			async workouts() {
				await latency();
				return workoutConfigSchema.parse(copy(workoutConfigFixture));
			},
			async internal() {
				await latency();
				return internalConfig();
			},
			async setPromotedChallenge(challengeId) {
				await latency();
				takeFailure();
				if (challengeId !== null) {
					const target = challenges.get(challengeId);
					const problem = !target
						? `Wyzwanie ${challengeId} nie istnieje`
						: target.status !== "published"
							? "Promować można tylko opublikowane wyzwanie"
							: !target.liveAtUtc
								? "Promować można tylko wyzwanie z datą premiery, nie plan"
								: null;
					if (problem) {
						reject([{ path: "promotedChallengeId", message: problem }]);
					}
				}
				promoted.set(challengeId);
				persist();
				return internalConfig();
			},
		},
		challenges: {
			async list() {
				await reading();
				return challengeSchema.array().parse(copy([...challenges.values()]));
			},
			async save(challenge, options) {
				await latency();
				takeFailure();
				const incoming = challengeSchema.parse(copy(challenge));
				const stored = challenges.get(incoming.id);
				if (stored) takeConcurrentChange(stored, incoming, challengeChange);
				checkEtag(stored, options.etag);
				reject(challengeProblems(incoming, stored));
				incoming.wasPublic = shownBefore(stored, incoming);
				return store(challenges, incoming);
			},
			async create(challenge) {
				await latency();
				takeFailure();
				const fields = newChallengeSchema.parse(copy(challenge));
				const incoming: Challenge = {
					...fields,
					id: freeId("C", challenges),
					etag: "",
					updatedAtUtc: now(),
					[UNKNOWN_FIELD]: "challenge:new",
				};
				reject(challengeProblems(incoming, undefined));
				incoming.wasPublic = shownBefore(undefined, incoming);
				return store(challenges, incoming);
			},
		},
		workouts: {
			async list() {
				await reading();
				return workoutSchema.array().parse(copy([...workouts.values()]));
			},
			async create(workout) {
				await latency();
				takeFailure();
				const fields = newWorkoutSchema.parse(copy(workout));
				const incoming: Workout = {
					...fields,
					id: freeId("W", workouts),
					etag: "",
					updatedAtUtc: now(),
					// A real backend would add its own fields to a new row too.
					[UNKNOWN_FIELD]: "workout:new",
				};
				reject(workoutProblems(incoming, undefined));
				incoming.wasPublic = shownBefore(undefined, incoming);
				return store(workouts, incoming);
			},
			async save(workout, options: SaveOptions) {
				await latency();
				takeFailure();
				const incoming = workoutSchema.parse(copy(workout));
				const stored = workouts.get(incoming.id);
				if (!stored) throw new ApiError("notFound", "Nie ma takiego treningu");
				takeConcurrentChange(stored, incoming, workoutChange);
				checkEtag(stored, options.etag);
				reject(workoutProblems(incoming, stored));
				incoming.wasPublic = shownBefore(stored, incoming);
				return store(workouts, incoming);
			},
		},
		media: {
			async list() {
				await reading();
				return mediaFileSchema.array().parse(copy([...media.values()]));
			},
			async upload(file, { relativePath, onProgress }) {
				const extension = extensionOf(relativePath);
				const type = AUDIO.has(extension)
					? "audio"
					: IMAGE.has(extension)
						? "image"
						: null;
				if (!type) {
					throw new ApiError(
						"validation",
						"Ten rodzaj pliku nie jest obsługiwany",
						{
							issues: [
								{
									path: "file",
									message: "Ten rodzaj pliku nie jest obsługiwany",
								},
							],
						},
					);
				}
				for (const fraction of [0.15, 0.4, 0.7, 0.9]) {
					await latency();
					onProgress?.(fraction);
				}
				takeFailure();

				const segments = relativePath.split("/").filter(Boolean);
				const name = segments.pop() ?? "plik";
				const stem = slugify(name.slice(0, -extension.length - 1)) || "plik";
				const folder =
					segments.map(slugify).filter(Boolean).join("/") || "other";
				const clean = `${folder}/${stem}.${extension}`;
				let path = clean;
				for (let n = 1; media.has(path); n++) {
					path = `${folder}/${stem}-${n}.${extension}`;
				}

				if (type === "image" && file.size <= KEEP_UPLOAD_BYTES) {
					const bytes = new Uint8Array(await file.arrayBuffer());
					uploads.set(path, toDataUrl(bytes, MIME[extension] ?? file.type));
					uploadSlot.set(Object.fromEntries(uploads));
				}
				media.set(path, {
					path,
					type,
					createdAtUtc: now(),
					sizeBytes: file.size,
					[UNKNOWN_FIELD]: "media",
				});
				persist();
				onProgress?.(1);
				return mediaUploadResultSchema.parse({
					requestedRelativePath: relativePath,
					relativePath: path,
					type,
					pathSanitized: clean !== relativePath,
					renamedToAvoidOverwrite: path !== clean,
				});
			},
			publicUrlFor(path) {
				// sample files have no real address
				return `https://media.example/${path}`;
			},
			urlFor(path) {
				const uploaded = uploads.get(path);
				if (uploaded) return uploaded;
				return AUDIO.has(extensionOf(path))
					? placeholderAudio()
					: placeholderImage(path);
			},
		},
		badges: badges.api,
		messages: messagesApi(kernel),
		users: usersApi(kernel, {
			badges: badges.all,
			workouts: () => [...workouts.values()],
			challenges: () => [...challenges.values()],
		}),
		planning: planningApi(kernel, {
			challenges: () => [...challenges.values()],
		}),
		settings: settingsApi(kernel),
		offers: offersApi(kernel),
		planSections: planSectionsApi(kernel, {
			source: () => (options.controls ?? mockControls).get().planSectionsSource,
			challenges: () => [...challenges.values()],
		}),
		cache: cacheApi(kernel),
	};
}

function sameList(a: readonly string[], b: readonly string[]) {
	return a.length === b.length && a.every((v, i) => v === b[i]);
}
