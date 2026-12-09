import { useEffect, useState } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import type { ApiIssue } from "@/data/api/errors";
import {
	blankChallenge,
	type Challenge,
	type ContentStatus,
} from "@/data/schemas/challenge";
import {
	challengeIssues,
	resizeDays,
	workoutsLostByResize,
} from "@/domain/challengeRules";
import { prunePlanning } from "@/domain/plannerOps";
import { deepEqual } from "@/domain/rebase";
import {
	isDefaultRecommendations,
	startingRecommendations,
	storedRecommendations,
} from "@/domain/recommendations";
import { restoredAs } from "@/domain/statusRules";
import { plural } from "@/domain/text";
import { trainingTypeIdsOf } from "@/features/config/useConfig";
import { ContentField } from "@/features/content/ContentField";
import { MediaField } from "@/features/media/MediaField";
import { applyPlanningChange } from "@/features/planner/planningActions";
import { usePlanning } from "@/features/planner/usePlanning";
import {
	confirmStatus,
	StatusField,
	statusDone,
} from "@/features/saving/StatusField";
import { useUnsavedGuard } from "@/features/saving/useUnsavedGuard";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { confirm } from "@/ui/confirm";
import { DateTimeField } from "@/ui/DateField";
import { Field, TextField } from "@/ui/Field";
import { IssuesNotice, placeIssues } from "@/ui/formIssues";
import { MultiSelect } from "@/ui/MultiSelect";
import { OrderedSelect } from "@/ui/OrderedSelect";
import { Select } from "@/ui/Select";
import { Switch } from "@/ui/Switch";
import { attempt, whileBusy } from "@/ui/tasks";
import { applyChallengeChange, offerCandidate } from "./challengeActions";
import { useChallengeRules } from "./useChallengeRules";

/** The app shows the first two (the next plan, then the alternative). */
const RECOMMENDED_NEXT_MAX = 3;

/** What the form holds. Lists of ids typed by hand are kept as text. */
export interface FormValues {
	status: ContentStatus;
	title: string;
	subtitle: string;
	internalTitle: string;
	categoryId: string | null;
	goalsIds: string[];
	difficultyLevelsIds: string[];
	addedAtUtc: string;
	liveAtUtc: string | null;
	endsAtUtc: string | null;
	availableAtUtc: string | null;
	lengthDays: number;
	visibleDaysUpFront: string;
	pro: boolean;
	unlockedBy: string;
	offeringId: string;
	discountedFor: string;
	offeringDiscountedId: string;
	badgeId: string | null;
	perfectCompletionBadgeId: string | null;
	imageRelativePath: string | null;
	descriptionFancyContent: Challenge["descriptionFancyContent"];
	recommendedNext: string[];
}

export const fromChallenge = (challenge: Challenge): FormValues => ({
	status: challenge.status,
	title: challenge.title,
	subtitle: challenge.subtitle ?? "",
	internalTitle: challenge.internalTitle ?? "",
	categoryId: challenge.categoryId,
	goalsIds: challenge.goalsIds,
	difficultyLevelsIds: challenge.difficultyLevelsIds,
	addedAtUtc: challenge.addedAtUtc,
	liveAtUtc: challenge.liveAtUtc,
	endsAtUtc: challenge.endsAtUtc,
	availableAtUtc: challenge.availableAtUtc,
	lengthDays: challenge.lengthDays,
	visibleDaysUpFront:
		challenge.visibleDaysUpFront === null
			? ""
			: String(challenge.visibleDaysUpFront),
	pro: challenge.pro,
	unlockedBy: challenge.unlockedByEntitlementIds.join(", "),
	offeringId: challenge.offeringId ?? "",
	discountedFor: challenge.discountedForEntitlementIds.join(", "),
	offeringDiscountedId: challenge.offeringDiscountedId ?? "",
	badgeId: challenge.badgeId,
	perfectCompletionBadgeId: challenge.perfectCompletionBadgeId,
	imageRelativePath: challenge.imageRelativePath,
	descriptionFancyContent: challenge.descriptionFancyContent,
	recommendedNext: startingRecommendations(
		challenge.recommendedNext.map((item) => item.id),
		challenge.defaultRecommendedNext.map((item) => item.id),
	),
});

const ids = (text: string) =>
	text
		.split(",")
		.map((part) => part.trim())
		.filter(Boolean);
const blank = (text: string) => text.trim() || null;

/**
 * Writes onto a challenge what was changed in the form since it was filled
 * (`opened`). A field left as it was is not written: the challenge may have
 * been saved by someone else since, and the form's old value would undo that.
 */
export function applyValues(
	draft: Challenge,
	values: FormValues,
	opened: FormValues = fromChallenge(draft),
) {
	const edited = (field: keyof FormValues) =>
		!deepEqual(values[field], opened[field]);

	if (edited("status")) draft.status = values.status;
	if (edited("title")) draft.title = values.title.trim();
	if (edited("subtitle")) draft.subtitle = values.subtitle.trim();
	if (edited("internalTitle"))
		draft.internalTitle = blank(values.internalTitle);
	if (edited("categoryId")) draft.categoryId = values.categoryId;
	if (edited("goalsIds")) draft.goalsIds = values.goalsIds;
	if (edited("difficultyLevelsIds"))
		draft.difficultyLevelsIds = values.difficultyLevelsIds;
	if (edited("addedAtUtc")) draft.addedAtUtc = values.addedAtUtc;
	if (edited("liveAtUtc")) draft.liveAtUtc = values.liveAtUtc;
	if (edited("endsAtUtc")) draft.endsAtUtc = values.endsAtUtc;
	if (edited("availableAtUtc")) draft.availableAtUtc = values.availableAtUtc;
	if (edited("visibleDaysUpFront"))
		draft.visibleDaysUpFront =
			values.visibleDaysUpFront.trim() === ""
				? null
				: Number(values.visibleDaysUpFront);
	if (edited("pro")) draft.pro = values.pro;
	// Access ids only mean something on a paid challenge, so switching it to
	// free here clears them. A stored free challenge that carries them (a
	// bundle unlocks with them and has no offering) keeps them.
	const madeFree = edited("pro") && !values.pro;
	if (edited("unlockedBy") || madeFree)
		draft.unlockedByEntitlementIds = values.pro ? ids(values.unlockedBy) : [];
	if (edited("offeringId") || madeFree)
		draft.offeringId = values.pro ? blank(values.offeringId) : null;
	if (edited("discountedFor") || madeFree)
		draft.discountedForEntitlementIds = values.pro
			? ids(values.discountedFor)
			: [];
	if (edited("offeringDiscountedId") || madeFree)
		draft.offeringDiscountedId = values.pro
			? blank(values.offeringDiscountedId)
			: null;
	if (edited("badgeId")) draft.badgeId = values.badgeId;
	if (edited("perfectCompletionBadgeId"))
		draft.perfectCompletionBadgeId = values.perfectCompletionBadgeId;
	if (edited("imageRelativePath"))
		draft.imageRelativePath = values.imageRelativePath;
	if (edited("descriptionFancyContent"))
		draft.descriptionFancyContent = values.descriptionFancyContent;
	if (edited("recommendedNext")) {
		// The backend's defaults left as they are: nothing is stored, the app
		// goes on using them. Keep whatever else the backend stores on an entry
		// that stays.
		draft.recommendedNext = storedRecommendations(
			values.recommendedNext,
			draft.defaultRecommendedNext.map((item) => item.id),
		).map(
			(id) => draft.recommendedNext.find((item) => item.id === id) ?? { id },
		);
	}

	if (edited("lengthDays")) {
		const lengthDays = Math.max(1, Math.round(Number(values.lengthDays)) || 1);
		if (lengthDays !== draft.lengthDays) {
			draft.lengthDays = lengthDays;
			for (const path of draft.paths) {
				path.days = resizeDays(path.days, lengthDays);
			}
		}
	}
}

/** Every field of the form, for placing problems next to them. */
const FIELDS = Object.keys(
	fromChallenge(blankChallenge() as Challenge),
) as Array<keyof FormValues>;

/** Which form field a problem belongs next to. */
const FIELD_OF: Record<string, keyof FormValues> = {
	unlockedByEntitlementIds: "unlockedBy",
	discountedForEntitlementIds: "discountedFor",
};

/** The second tab of a challenge: everything about it except the plans. */
export function ChallengeContentForm({ challenge }: { challenge: Challenge }) {
	const planning = usePlanning(challenge.id);
	const { config, context, badges, challenges } = useChallengeRules(
		challenge.id,
	);
	const form = useForm<FormValues>({ defaultValues: fromChallenge(challenge) });
	const { control, register, formState } = form;
	const [busy, setBusy] = useState(false);
	const [other, setOther] = useState<readonly ApiIssue[]>([]);
	const readOnly = challenge.status === "deleted";
	const paid = useWatch({ control, name: "pro" });
	const dirty = formState.isDirty;
	/** The form's values when it was filled, or last saved. */
	const opened = () => formState.defaultValues as FormValues;

	// The JSON preview in the page header shows what this form would save.
	useEffect(() =>
		offerCandidate(challenge.id, () => {
			const draft = structuredClone(challenge);
			applyValues(draft, form.getValues(), opened());
			return draft;
		}),
	);

	// Leaving the tab or the page with unsaved input asks first.
	useUnsavedGuard(dirty, "Zmiany w treści wyzwania nie zostały zapisane.");

	const showIssues = (issues: readonly ApiIssue[]) =>
		setOther(
			placeIssues(
				form,
				FIELDS,
				issues.map((issue) => ({
					...issue,
					path: FIELD_OF[issue.path] ?? issue.path,
				})),
			),
		);

	const save = async () => {
		form.clearErrors();
		setOther([]);
		const values = form.getValues();
		const before = opened();
		const moved = values.status !== challenge.status;

		if (moved) {
			// Checked before asking: a change that cannot go through is not
			// worth a question.
			const candidate = structuredClone(challenge);
			applyValues(candidate, values, before);
			const issues = challengeIssues(candidate, config, context);
			if (issues.length > 0) {
				showIssues(issues);
				return;
			}
			const withEdits = (Object.keys(values) as Array<keyof FormValues>).some(
				(field) =>
					field !== "status" && !deepEqual(values[field], before[field]),
			);
			if (
				!(await confirmStatus(
					"challenge",
					challenge.status,
					values.status,
					withEdits,
				))
			) {
				return;
			}
		}

		const lengthDays = Math.max(1, Math.round(Number(values.lengthDays)) || 1);
		const lost = workoutsLostByResize(challenge.paths, lengthDays);
		if (lost > 0) {
			const sure = await confirm({
				title: "Skrócić wyzwanie?",
				description: `Z planów zniknie ${plural(lost, "trening", "treningi", "treningów")} z dni po ${lengthDays}.`,
				confirmLabel: "Skróć",
				destructive: true,
			});
			if (!sure) return;
		}

		const applied = await whileBusy(setBusy, () =>
			attempt(async () => {
				const result = await applyChallengeChange(
					challenge,
					(draft) => applyValues(draft, values, before),
					{
						config,
						context,
						done: !moved
							? "Zapisano"
							: challenge.status === "deleted"
								? restoredAs(challenge, "challenge")
								: (statusDone("challenge", values.status) ?? "Zapisano"),
					},
				);
				// Notes and colours of days that no longer exist go with them.
				if (result.ok && planning && lengthDays < challenge.lengthDays) {
					const paths = challenge.paths.map((path) => ({
						...path,
						days: resizeDays(path.days, lengthDays),
					}));
					await applyPlanningChange(
						planning,
						(draft) => {
							draft.variants = prunePlanning(draft, paths).variants;
						},
						trainingTypeIdsOf(config),
					);
				}
				return result;
			}),
		);
		// A conflict or a failed save is held by the saver; the notice above
		// the tabs explains.
		if (!applied.ok) return;
		if (applied.value.ok) form.reset(values);
		else showIssues(applied.value.issues);
	};

	const error = (field: keyof FormValues) => formState.errors[field]?.message;
	const defaultNext = challenge.defaultRecommendedNext.map((item) => item.id);
	const others = challenges.filter(
		(c) => c.id !== challenge.id && c.status !== "deleted",
	);

	return (
		<form
			// Our own messages, next to the fields, instead of the browser's.
			noValidate
			onSubmit={(event) => {
				event.preventDefault();
				void save();
			}}
			className="flex flex-col gap-4 pb-20"
		>
			<IssuesNotice title="Nie można zapisać" issues={other} />

			<Card className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
				<Controller
					control={control}
					name="status"
					render={({ field }) => (
						<StatusField
							noun="challenge"
							stored={challenge}
							value={field.value}
							onChange={field.onChange}
							blocked={
								context.promotedChallengeId === challenge.id
									? { deleted: "jest promowane" }
									: undefined
							}
							disabled={busy}
							error={error("status")}
						/>
					)}
				/>
			</Card>

			<fieldset
				disabled={readOnly || busy}
				className="grid min-w-0 items-start gap-4 xl:grid-cols-2"
			>
				<Card className="flex flex-col gap-4">
					<h2 className="text-lg font-semibold">Podstawowe</h2>
					<TextField
						label="Nazwa"
						required
						error={error("title")}
						{...register("title")}
					/>
					<TextField
						label="Podtytuł"
						required
						error={error("subtitle")}
						{...register("subtitle")}
					/>
					<TextField
						label="Komentarz"
						hint="Niewidoczny w aplikacji."
						{...register("internalTitle")}
					/>
					<Controller
						control={control}
						name="categoryId"
						render={({ field }) => (
							<Field
								label="Kategoria"
								hint="Dotyczy planów. Wyzwanie z datą premiery jej nie potrzebuje."
								error={error("categoryId")}
							>
								{() => (
									<Select
										label="Kategoria"
										placeholder="Bez kategorii"
										options={config.challengeCategories.map((c) => ({
											value: c.id,
											label: c.title,
										}))}
										value={field.value}
										onChange={field.onChange}
										disabled={readOnly}
										clearable
										className="w-full"
									/>
								)}
							</Field>
						)}
					/>
					<Controller
						control={control}
						name="goalsIds"
						render={({ field }) => (
							<Field label="Cele" error={error("goalsIds")}>
								{() => (
									<MultiSelect
										label="Cele"
										options={config.challengeGoals.map((g) => ({
											value: g.id,
											label: g.title,
										}))}
										value={field.value}
										onChange={field.onChange}
										placeholder="Brak"
										disabled={readOnly}
									/>
								)}
							</Field>
						)}
					/>
					<Controller
						control={control}
						name="difficultyLevelsIds"
						render={({ field }) => (
							<Field
								label="Poziomy trudności"
								error={error("difficultyLevelsIds")}
							>
								{() => (
									<MultiSelect
										label="Poziomy trudności"
										options={config.difficultyLevels.map((d) => ({
											value: d.id,
											label: d.title,
										}))}
										value={field.value}
										onChange={field.onChange}
										placeholder="Brak"
										disabled={readOnly}
									/>
								)}
							</Field>
						)}
					/>
				</Card>

				<Card className="flex flex-col gap-4">
					<h2 className="text-lg font-semibold">Terminy i czas trwania</h2>
					<Controller
						control={control}
						name="liveAtUtc"
						render={({ field }) => (
							<DateTimeField
								label="Data premiery"
								hint="Z datą premiery to wyzwanie, bez niej plan. Ustaw godzinę 13:00: wyzwanie i tak jest dostępne od północy, a to chroni przed błędem „dołączenia w dniu 2”."
								value={field.value}
								onChange={field.onChange}
								disabled={readOnly}
							/>
						)}
					/>
					<Controller
						control={control}
						name="endsAtUtc"
						render={({ field }) => (
							<DateTimeField
								label="Data ukrycia"
								hint="Kiedy wyzwanie znika z listy wyzwań."
								value={field.value}
								onChange={field.onChange}
								disabled={readOnly}
							/>
						)}
					/>
					<Controller
						control={control}
						name="availableAtUtc"
						render={({ field }) => (
							<DateTimeField
								label="Widoczne od"
								value={field.value}
								onChange={field.onChange}
								disabled={readOnly}
							/>
						)}
					/>
					<Controller
						control={control}
						name="addedAtUtc"
						render={({ field }) => (
							<DateTimeField
								label="Data dodania"
								value={field.value}
								onChange={(value) =>
									field.onChange(value ?? new Date().toISOString())
								}
								disabled={readOnly}
							/>
						)}
					/>
					<div className="grid grid-cols-2 gap-4">
						<TextField
							label="Czas trwania (dni)"
							type="number"
							min={1}
							hint="Plany wariantów dopasują się do tej liczby."
							error={error("lengthDays")}
							{...register("lengthDays", { valueAsNumber: true })}
						/>
						<TextField
							label="Widoczne dni do przodu"
							type="number"
							min={0}
							max={100}
							hint="Od 0 do 100."
							error={error("visibleDaysUpFront")}
							{...register("visibleDaysUpFront")}
						/>
					</div>
				</Card>

				<Card className="flex flex-col gap-4">
					<h2 className="text-lg font-semibold">Miniaturka i dostęp</h2>
					<Controller
						control={control}
						name="imageRelativePath"
						render={({ field }) => (
							<MediaField
								label="Miniaturka"
								kind="image"
								folderId="challenges"
								value={field.value}
								onChange={field.onChange}
								error={error("imageRelativePath")}
								disabled={readOnly}
							/>
						)}
					/>
					<Controller
						control={control}
						name="pro"
						render={({ field }) => (
							<Switch
								label="Płatne"
								hint="Włącz, jeśli dostęp wymaga wykupienia osobnego produktu."
								checked={field.value}
								onChange={field.onChange}
								disabled={readOnly}
							/>
						)}
					/>
					{paid && (
						<>
							<TextField
								label="Entitlementy odblokowujące"
								placeholder="id1, id2"
								hint="Identyfikatory po przecinku. Pierwszy to ten, który daje zakup tego wyzwania."
								error={error("unlockedBy")}
								{...register("unlockedBy")}
							/>
							<TextField
								label="Offering w najwyższej cenie"
								error={error("offeringId")}
								{...register("offeringId")}
							/>
							<TextField
								label="Entitlementy widzące cenę ze zniżką"
								placeholder="id1, id2"
								error={error("discountedFor")}
								{...register("discountedFor")}
							/>
							<TextField
								label="Offering przeceniony"
								error={error("offeringDiscountedId")}
								{...register("offeringDiscountedId")}
							/>
						</>
					)}
				</Card>

				<Card className="flex flex-col gap-4">
					<h2 className="text-lg font-semibold">Odznaki i co dalej</h2>
					{(
						[
							["badgeId", "Odznaka za wykonanie"],
							["perfectCompletionBadgeId", "Odznaka za wykonanie w 100%"],
						] as const
					).map(([name, label]) => (
						<Controller
							key={name}
							control={control}
							name={name}
							render={({ field }) => (
								<Field label={label} error={error(name)}>
									{() => (
										<Select
											label={label}
											placeholder="Wybierz odznakę"
											options={badges.map((badge) => ({
												value: badge.id,
												label: badge.name,
											}))}
											value={field.value}
											onChange={field.onChange}
											disabled={readOnly}
											clearable
											className="w-full"
										/>
									)}
								</Field>
							)}
						/>
					))}
					<Controller
						control={control}
						name="recommendedNext"
						render={({ field }) => (
							<Field
								label="Polecane dalej"
								hint={
									defaultNext.length === 0
										? "Co zaproponować po ukończeniu tego wyzwania, w tej kolejności: pierwsze to następny plan, drugie to alternatywa."
										: isDefaultRecommendations(field.value, defaultNext)
											? "To domyślne polecenia z listy treści, zapisane w backendzie. Bez zmian nic się nie zapisuje; zmień je, żeby zapisać własne dla tego wyzwania."
											: "Własne polecenia tego wyzwania: po zapisaniu zastępują domyślne z listy treści. Pierwsze to następny plan, drugie to alternatywa."
								}
								error={error("recommendedNext")}
							>
								{({ invalid }) => (
									<OrderedSelect
										label="Polecane dalej"
										options={others.map((c) => ({
											value: c.id,
											label: c.title,
											hint: c.id,
										}))}
										value={field.value}
										onChange={field.onChange}
										max={RECOMMENDED_NEXT_MAX}
										emptyText={
											defaultNext.length > 0
												? "Pusto: aplikacja pokaże wtedy domyślne polecenia z listy treści."
												: "Brak: aplikacja zaproponuje coś sama."
										}
										disabled={readOnly}
										invalid={invalid}
									/>
								)}
							</Field>
						)}
					/>
				</Card>

				{/* The description always has the full width to itself: its editor
				    shows blocks and preview side by side only when there is room. */}
				<Card className="xl:col-span-2">
					<div>
						<Controller
							control={control}
							name="descriptionFancyContent"
							render={({ field }) => (
								<ContentField
									label="Opis"
									editorTitle="Opis wyzwania"
									value={field.value}
									onChange={field.onChange}
									imageFolderId="challenges"
									error={error("descriptionFancyContent")}
									disabled={readOnly || busy}
								/>
							)}
						/>
					</div>
				</Card>
			</fieldset>

			<div className="fixed inset-x-0 bottom-0 z-30 border-line border-t bg-surface">
				<div className="mx-auto flex max-w-[1500px] items-center justify-end gap-3 px-4 py-3 md:px-6">
					<span className="text-sm text-muted">
						{dirty ? "Niezapisane zmiany" : "Brak zmian"}
					</span>
					<Button
						size="md"
						disabled={!dirty || busy}
						onClick={() => form.reset(fromChallenge(challenge))}
					>
						Cofnij zmiany
					</Button>
					<Button
						type="submit"
						variant="primary"
						size="md"
						disabled={!dirty || busy}
					>
						{busy ? "Zapisywanie…" : "Zapisz zmiany"}
					</Button>
				</div>
			</div>
		</form>
	);
}
