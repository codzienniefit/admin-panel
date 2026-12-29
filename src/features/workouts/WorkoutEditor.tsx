import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { type ApiIssue, errorMessage, isApiError } from "@/data/api/errors";
import { badgesCollection } from "@/data/collections/badges";
import { challengesCollection } from "@/data/collections/challenges";
import {
	createWorkout,
	workoutSaver,
	workoutsCollection,
	workoutTarget,
} from "@/data/collections/workouts";
import type { ContentStatus } from "@/data/schemas/challenge";
import {
	blankWorkout,
	type NewWorkout,
	type Workout,
} from "@/data/schemas/workout";
import { formatDateTime } from "@/domain/dates";
import {
	replaceGroup,
	specialNeedIdsOf,
	splitTrainingTypes,
} from "@/domain/specialNeeds";
import { restoredAs, restoreStatusFor } from "@/domain/statusRules";
import { challengesUsing } from "@/domain/workoutFilters";
import {
	DURATION_MAX,
	DURATION_MIN,
	statusChangeFrom,
	workoutIssues,
} from "@/domain/workoutRules";
import { useConfig } from "@/features/config/useConfig";
import { ContentField } from "@/features/content/ContentField";
import { useLoadFailed } from "@/features/loading/useLoadFailed";
import { useRows } from "@/features/loading/useRows";
import { MediaField } from "@/features/media/MediaField";
import {
	applyChange,
	editedFields,
	previewChange,
	savedDescription,
	toastUnchanged,
} from "@/features/saving/applyChange";
import { HeldEditsNotice } from "@/features/saving/HeldEditsNotice";
import { useJsonPreview } from "@/features/saving/JsonPreview";
import {
	confirmStatus,
	StatusField,
	statusDone,
} from "@/features/saving/StatusField";
import { useUnsavedGuard } from "@/features/saving/useUnsavedGuard";
import { Button } from "@/ui/Button";
import { DateTimeField } from "@/ui/DateField";
import { Dialog } from "@/ui/Dialog";
import {
	confirmDiscard,
	EditorPlaceholder,
	MoreActions,
} from "@/ui/EditorParts";
import {
	FORMAT_META,
	levelMeta,
	RECORDING_STATUS_META,
	trainingTypeMeta,
} from "@/ui/enums";
import { Field, TextAreaField, TextField } from "@/ui/Field";
import { generalIssue, IssuesNotice, placeIssues } from "@/ui/formIssues";
import { MultiSelect } from "@/ui/MultiSelect";
import { Notice } from "@/ui/Notice";
import { Select } from "@/ui/Select";
import { Switch } from "@/ui/Switch";
import { attempt, whileBusy } from "@/ui/tasks";
import { toast } from "@/ui/toast";
import type { Tone } from "@/ui/tones";
import { WorkoutAppCardOf } from "./WorkoutAppCard";

/** The fields the form edits. Everything else on a workout passes through. */
type FormValues = Pick<
	NewWorkout,
	| "title"
	| "internalTitle"
	| "pro"
	| "durationMinutes"
	| "levelId"
	| "equipmentIds"
	| "trainingTypeIds"
	| "videoUrl"
	| "audioRelativePath"
	| "imageRelativePath"
	| "badgeId"
	| "addedAtUtc"
	| "liveAtUtc"
	| "availableAtUtc"
	| "descriptionFancyContent"
	| "recordingStatus"
	| "format"
	| "runningDescription"
	| "status"
>;

const FIELDS: ReadonlyArray<keyof FormValues> = [
	"title",
	"internalTitle",
	"pro",
	"durationMinutes",
	"levelId",
	"equipmentIds",
	"trainingTypeIds",
	"videoUrl",
	"audioRelativePath",
	"imageRelativePath",
	"badgeId",
	"addedAtUtc",
	"liveAtUtc",
	"availableAtUtc",
	"descriptionFancyContent",
	"recordingStatus",
	"format",
	"runningDescription",
	"status",
];

const FIELD_LABELS: Record<string, string> = {
	title: "Nazwa",
	internalTitle: "Komentarz",
	pro: "Płatny",
	durationMinutes: "Czas",
	levelId: "Poziom",
	equipmentIds: "Sprzęt",
	trainingTypeIds: "Typ",
	videoUrl: "Link",
	audioRelativePath: "Audio",
	imageRelativePath: "Miniaturka",
	badgeId: "Odznaka",
	addedAtUtc: "Data dodania",
	liveAtUtc: "Data live",
	availableAtUtc: "Data premiery",
	descriptionFancyContent: "Opis",
	recordingStatus: "Status nagrania",
	format: "Format",
	runningDescription: "Opis biegania",
	status: "Status",
};

/** Longest running description the backend takes (PANEL_MAX there). */
const RUNNING_DESCRIPTION_MAX = 2000;

/** The options of a choice, plus a stored value this build does not know. */
function withStored(
	meta: Record<string, { label: string; tone: Tone }>,
	stored: string | null | undefined,
) {
	const options = Object.entries(meta).map(([value, item]) => ({
		value,
		label: item.label,
		tone: item.tone,
	}));
	return stored && !(stored in meta)
		? [...options, { value: stored, label: stored, tone: "grey" as Tone }]
		: options;
}

function pickFields(source: NewWorkout): FormValues {
	const values = {} as Record<string, unknown>;
	for (const field of FIELDS) values[field] = source[field];
	return values as FormValues;
}

/** What the form holds, in the shape that is stored. */
function normalise(values: FormValues): FormValues {
	const blank = (text: string | null) => text?.trim() || null;
	return {
		...values,
		title: values.title.trim(),
		internalTitle: blank(values.internalTitle),
		videoUrl: blank(values.videoUrl),
		durationMinutes: Number(values.durationMinutes) || 0,
		// Absent stays absent: a backend without these fields refuses them.
		...(values.runningDescription === undefined
			? {}
			: { runningDescription: blank(values.runningDescription) }),
	};
}

interface WorkoutEditorProps {
	/** null creates a new workout. */
	workoutId: string | null;
	onClose: () => void;
	/** Called with the id the server gave a new workout. */
	onCreated: (workoutId: string) => void;
}

export function WorkoutEditor({
	workoutId,
	onClose,
	onCreated,
}: WorkoutEditorProps) {
	const { data, isLoading } = useRows(workoutsCollection);
	const failed = useLoadFailed(
		"Nie udało się wczytać treningów",
		workoutsCollection,
	);
	const workout = workoutId
		? (data?.find((item) => item.id === workoutId) ?? null)
		: null;

	// A new one waits for the list too: what is created is added to it.
	if (isLoading || (workoutId && !workout)) {
		return (
			<EditorPlaceholder
				loading={isLoading}
				failed={failed}
				missingTitle="Nie ma takiego treningu"
				missingText={`Trening ${workoutId} nie istnieje albo został usunięty na stałe.`}
				onClose={onClose}
				size="full"
			/>
		);
	}

	return (
		<WorkoutForm
			// A different workout is a different form.
			key={workout?.id ?? "new"}
			workout={workout}
			onClose={onClose}
			onCreated={onCreated}
		/>
	);
}

interface WorkoutFormProps {
	workout: Workout | null;
	onClose: () => void;
	onCreated: (workoutId: string) => void;
}

function WorkoutForm({ workout, onClose, onCreated }: WorkoutFormProps) {
	const config = useConfig().workouts;
	const { data: badges, isLoading: loadingBadges } = useRows(badgesCollection);
	const { data: challenges } = useRows(challengesCollection);
	const failed = useLoadFailed(
		"Nie udało się wczytać odznak i wyzwań",
		badgesCollection,
		challengesCollection,
	);

	const [base] = useState<NewWorkout>(() => workout ?? blankWorkout());
	const form = useForm<FormValues>({ defaultValues: pickFields(base) });
	const { control, register, formState } = form;
	const format = form.watch("format");
	// for the app's card preview, as typed
	const watched = form.watch();
	const runningDescription = form.watch("runningDescription");
	const [busy, setBusy] = useState(false);
	const [problems, setProblems] = useState<readonly ApiIssue[]>([]);
	const leave = useUnsavedGuard(
		formState.isDirty,
		"Zmiany w tym treningu nie zostały zapisane.",
	);

	// as saved; the form's own value is what the next save makes it
	const status: ContentStatus = workout?.status ?? "draft";
	const isDeleted = status === "deleted";
	const nextStatus = form.watch("status");
	const usedIn = workout ? challengesUsing(challenges ?? [], workout.id) : [];
	const assignableBadges = (badges ?? []).filter(
		(badge) => badge.type === "normal" && !badge.isHidden,
	);
	// Offered: visible ones. Accepted, as by the backend: a hidden one too, so
	// that a workout that has one can still be saved as it is.
	const badgeIds = new Set(
		(badges ?? [])
			.filter((badge) => badge.type === "normal")
			.map((badge) => badge.id),
	);
	// Not the config's `duration`: that is the range of the app's filter, and
	// a real workout can be shorter or longer.
	const specialNeedIds = specialNeedIdsOf(config);
	const minMinutes = DURATION_MIN;
	const maxMinutes = DURATION_MAX;

	const showIssues = (issues: readonly ApiIssue[]) =>
		setProblems(placeIssues(form, FIELDS, issues));
	/** Only what was typed since the form was filled; see `editedFields`. */
	const edits = (values: FormValues) =>
		editedFields(normalise(form.formState.defaultValues as FormValues), values);

	/** Saves the form, its status included. */
	const save = async () => {
		form.clearErrors();
		setProblems([]);
		const values = normalise(form.getValues());
		const candidate: NewWorkout = { ...base, ...values };
		// Until the badge list has arrived the badge is not checked here (every
		// badge would look unknown); the server checks it either way.
		const rules = (item: NewWorkout) =>
			workoutIssues(item, config, {
				...(loadingBadges ? {} : { badgeIds }),
				statusChangeFrom: statusChangeFrom(workout, item),
			});

		// The same rules the server applies, checked first so that problems
		// show next to their fields without a round trip, and before asking
		// about a status change that could not go through anyway.
		const issues = rules(candidate);
		if (issues.length > 0) {
			showIssues(issues);
			return;
		}
		const { status: _status, ...otherEdits } = edits(values);
		const sure = await confirmStatus(
			"workout",
			workout?.status,
			values.status,
			workout ? Object.keys(otherEdits).length > 0 : false,
		);
		if (!sure) return;

		if (!workout) {
			const created = await whileBusy(setBusy, () =>
				attempt(() => createWorkout(candidate)),
			);
			if (!created.ok) {
				// A failed create has nothing to hold on to; say so in place.
				const { error } = created;
				showIssues(
					isApiError(error) && error.kind === "validation"
						? error.issues
						: [generalIssue(errorMessage(error, "Nie udało się zapisać"))],
				);
				return;
			}
			toast({ title: "Trening utworzony", tone: "green" });
			leave();
			onCreated(created.value.id);
			return;
		}

		const applied = await whileBusy(setBusy, () =>
			attempt(() =>
				applyChange(
					workoutTarget,
					workout,
					(draft) => {
						Object.assign(draft, edits(values));
					},
					{ issuesOf: rules },
				),
			),
		);
		// A conflict or a failed save: the saver now holds the edits and
		// HeldEditsNotice explains what happened.
		if (!applied.ok) return;
		if (!applied.value.ok) {
			showIssues(applied.value.issues);
			return;
		}
		if (!applied.value.changed) {
			// Nothing was sent: say so rather than close as if saved. The form
			// stays open, with what was typed.
			toastUnchanged();
			return;
		}
		{
			const moved = values.status !== workout.status;
			const title = !moved
				? "Trening zapisany"
				: workout.status === "deleted"
					? restoredAs(workout, "workout")
					: (statusDone("workout", values.status) ?? "Trening zapisany");
			toast({
				title,
				description: savedDescription(applied.value, FIELD_LABELS),
				tone: "green",
			});
		}
		leave();
		onClose();
	};

	const requestClose = async () => {
		const sure = await confirmDiscard(
			formState.isDirty && !busy,
			"Zmiany w tym treningu nie zostały zapisane.",
		);
		if (!sure) return;
		leave();
		onClose();
	};

	// Built the way `save` builds it, so the preview shows what a save sends.
	const json = useJsonPreview("treningu", () => {
		const values = normalise(form.getValues());
		return workout
			? previewChange(workoutTarget, workout, (draft) => {
					Object.assign(draft, edits(values));
				})
			: { before: undefined, after: { ...base, ...values } };
	});

	// a workout the app has shown comes back hidden, never as a draft
	const restoreTarget = workout ? restoreStatusFor(workout) : "draft";

	const error = (field: keyof FormValues) => formState.errors[field]?.message;

	return (
		<Dialog
			open
			onClose={() => void requestClose()}
			title={workout ? workout.title || "Bez nazwy" : "Nowy trening"}
			description={
				workout
					? `${workout.id} · zmieniono ${formatDateTime(workout.updatedAtUtc)}`
					: "Status „Szkic” pozwala dokończyć go później; „Opublikowane” od razu pokazuje go w aplikacji."
			}
			size="full"
			footer={
				<>
					<MoreActions actions={[json.action]} />
					<Button size="md" onClick={() => void requestClose()}>
						Anuluj
					</Button>
					<Button
						size="md"
						variant="primary"
						disabled={busy || (isDeleted && nextStatus === "deleted")}
						onClick={() => void save()}
					>
						{busy
							? "Zapisywanie…"
							: workout
								? "Zapisz zmiany"
								: "Utwórz trening"}
					</Button>
				</>
			}
		>
			<div className="flex flex-col gap-5">
				{failed}
				<div className="grid grid-cols-1 gap-4 md:grid-cols-2">
					<Controller
						control={control}
						name="status"
						render={({ field }) => (
							<StatusField
								noun="workout"
								stored={workout ?? undefined}
								value={field.value}
								onChange={field.onChange}
								blocked={
									usedIn.length > 0
										? { deleted: "używany w wyzwaniach" }
										: undefined
								}
								disabled={busy}
								error={error("status")}
							/>
						)}
					/>
				</div>
				<div className="flex flex-wrap items-center gap-2">
					{usedIn.length > 0 && (
						<span className="text-xs text-muted">
							Używany w:{" "}
							{usedIn
								.slice(0, 3)
								.map((c) => c.title)
								.join(", ")}
							{usedIn.length > 3 && ` i ${usedIn.length - 3} innych`}
						</span>
					)}
				</div>

				{workout && (
					<HeldEditsNotice
						saver={workoutSaver}
						id={workout.id}
						describe={(location) => FIELD_LABELS[location] ?? location}
						onResolved={(kept) => {
							if (kept === "mine") {
								toast({ title: "Trening zapisany", tone: "green" });
								onClose();
								return;
							}
							const server = workoutsCollection.get(workout.id);
							if (server) form.reset(pickFields(server));
						}}
					/>
				)}
				<IssuesNotice title="Nie można zapisać" issues={problems} />
				{isDeleted && (
					<Notice tone="grey" title="Ten trening jest w koszu">
						Nie widać go w aplikacji i nie można go edytować.{" "}
						{restoreTarget === "hidden"
							? "Był już opublikowany, więc wraca jako ukryty: osoby, które go miały, nadal go widzą, nowe go nie znajdą. Żeby go przywrócić, zmień status na „Ukryte” i zapisz. Opublikujesz go ponownie, kiedy będzie gotowy."
							: "Nigdy nie był opublikowany, więc wraca jako szkic. Żeby go przywrócić, zmień status na „Szkic” i zapisz."}
					</Notice>
				)}

				<fieldset
					disabled={isDeleted || busy}
					className="grid grid-cols-1 gap-4 md:grid-cols-2"
				>
					<div className="md:col-span-2">
						<TextField
							label="Nazwa"
							required
							error={error("title")}
							{...register("title")}
						/>
					</div>
					<TextField
						label="Komentarz"
						hint="Niewidoczny w aplikacji."
						error={error("internalTitle")}
						{...register("internalTitle")}
					/>
					<TextField
						label="Czas (min)"
						type="number"
						min={minMinutes}
						max={maxMinutes}
						hint={`Od ${minMinutes} do ${maxMinutes} minut.`}
						error={error("durationMinutes")}
						{...register("durationMinutes", { valueAsNumber: true })}
					/>

					<Controller
						control={control}
						name="levelId"
						render={({ field }) => (
							<Field label="Poziom" error={error("levelId")}>
								{() => (
									<Select
										label="Poziom"
										options={config.trainingLevels.map((level) => ({
											value: level.id,
											label: level.title,
											tone: levelMeta(level.id).tone,
										}))}
										value={field.value}
										onChange={field.onChange}
										invalid={Boolean(error("levelId"))}
										disabled={isDeleted}
										clearable
										className="w-full"
									/>
								)}
							</Field>
						)}
					/>
					{/* One stored list, two groups on screen: see domain/specialNeeds.ts.
					    "Wybierz przynajmniej jeden typ treningu" and the like belong to
					    "Typ": a special need alone is not a training type. */}
					<Controller
						control={control}
						name="trainingTypeIds"
						render={({ field }) => {
							const { types, needs } = splitTrainingTypes(
								field.value,
								specialNeedIds,
							);
							return (
								<>
									<Field label="Typ" error={error("trainingTypeIds")}>
										{() => (
											<MultiSelect
												label="Typ"
												options={config.trainingTypes
													.filter((type) => !specialNeedIds.has(type.id))
													.map((type) => ({
														value: type.id,
														label: type.title,
														tone: trainingTypeMeta(type.id).tone,
													}))}
												value={types}
												onChange={(picked) =>
													field.onChange(
														replaceGroup(
															field.value,
															(id) => !specialNeedIds.has(id),
															picked,
														),
													)
												}
												invalid={Boolean(error("trainingTypeIds"))}
												disabled={isDeleted}
											/>
										)}
									</Field>
									{specialNeedIds.size > 0 && (
										<Field
											label="Dopasowane do potrzeb"
											hint="Służy tylko do filtrowania. Nie jest widoczne na karcie treningu. Treningi o poziomie »W ciąży« są traktowane jako bezpieczne w ciąży automatycznie."
										>
											{() => (
												<MultiSelect
													label="Dopasowane do potrzeb"
													options={(config.specialNeeds ?? []).map((need) => ({
														value: need.id,
														label: need.title,
													}))}
													value={needs}
													onChange={(picked) =>
														field.onChange(
															replaceGroup(
																field.value,
																(id) => specialNeedIds.has(id),
																picked,
															),
														)
													}
													disabled={isDeleted}
												/>
											)}
										</Field>
									)}
								</>
							);
						}}
					/>
					<Controller
						control={control}
						name="equipmentIds"
						render={({ field }) => (
							<Field label="Sprzęt" error={error("equipmentIds")}>
								{() => (
									<MultiSelect
										label="Sprzęt"
										options={config.equipmentTypes.map((item) => ({
											value: item.id,
											label: item.title,
										}))}
										value={field.value}
										onChange={field.onChange}
										placeholder="Brak"
										disabled={isDeleted}
									/>
								)}
							</Field>
						)}
					/>
					<Controller
						control={control}
						name="badgeId"
						render={({ field }) => (
							<Field label="Odznaka za wykonanie" error={error("badgeId")}>
								{() => (
									<Select
										label="Odznaka za wykonanie"
										placeholder="Wybierz odznakę"
										options={assignableBadges.map((badge) => ({
											value: badge.id,
											label: badge.name,
										}))}
										value={field.value}
										onChange={field.onChange}
										disabled={isDeleted}
										clearable
										className="w-full"
									/>
								)}
							</Field>
						)}
					/>

					<Controller
						control={control}
						name="recordingStatus"
						render={({ field }) => (
							<Field
								label="Status nagrania"
								hint="Dla zespołu; aplikacja tego nie pokazuje."
								error={error("recordingStatus")}
							>
								{() => (
									<Select
										label="Status nagrania"
										placeholder="Nie ustawiono"
										options={withStored(RECORDING_STATUS_META, field.value)}
										value={field.value ?? null}
										onChange={field.onChange}
										disabled={isDeleted}
										clearable
										className="w-full"
									/>
								)}
							</Field>
						)}
					/>
					<Controller
						control={control}
						name="format"
						render={({ field }) => (
							<Field
								label="Format"
								hint="Premiera, live albo bieganie; dla zespołu."
								error={error("format")}
							>
								{() => (
									<Select
										label="Format"
										placeholder="Nie ustawiono"
										options={withStored(FORMAT_META, field.value)}
										value={field.value ?? null}
										onChange={field.onChange}
										disabled={isDeleted}
										clearable
										className="w-full"
									/>
								)}
							</Field>
						)}
					/>
					{(format === "running" || runningDescription) && (
						<div className="md:col-span-2">
							<TextAreaField
								label="Opis biegania"
								hint="Dla zespołu: tempo, dystans, jak biec."
								maxLength={RUNNING_DESCRIPTION_MAX}
								rows={3}
								error={error("runningDescription")}
								disabled={isDeleted}
								{...register("runningDescription")}
							/>
						</div>
					)}

					<div className="md:col-span-2">
						<Controller
							control={control}
							name="pro"
							render={({ field }) => (
								<Switch
									label="Płatny"
									hint="Dostępny tylko w wersji Pro."
									checked={field.value}
									onChange={field.onChange}
									disabled={isDeleted}
								/>
							)}
						/>
					</div>

					<div className="md:col-span-2">
						<TextField
							label="Link do filmu (YouTube)"
							type="url"
							placeholder="https://"
							hint="Trening ma albo film, albo plik audio."
							error={error("videoUrl")}
							{...register("videoUrl")}
						/>
					</div>
					{/* The thumbnail and, beside it, the card the app will draw from it. */}
					<div className="grid items-start gap-4 md:col-span-2 md:grid-cols-[minmax(0,1fr)_351px]">
						<Controller
							control={control}
							name="imageRelativePath"
							render={({ field }) => (
								<MediaField
									label="Miniaturka"
									kind="image"
									folderId="workouts"
									value={field.value}
									onChange={field.onChange}
									error={error("imageRelativePath")}
									disabled={isDeleted}
								/>
							)}
						/>
						<section aria-label="Podgląd karty" className="flex flex-col gap-1">
							<h3 className="text-sm font-semibold">Podgląd karty</h3>
							<p className="text-xs text-muted">Design przybliżony.</p>
							<WorkoutAppCardOf workout={watched} />
						</section>
					</div>
					<Controller
						control={control}
						name="audioRelativePath"
						render={({ field }) => (
							<MediaField
								label="Plik audio"
								kind="audio"
								folderId="audio"
								value={field.value}
								onChange={field.onChange}
								error={error("audioRelativePath")}
								disabled={isDeleted}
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
								disabled={isDeleted}
							/>
						)}
					/>
					<Controller
						control={control}
						name="liveAtUtc"
						render={({ field }) => (
							<DateTimeField
								label="Data live"
								// a day picked first gets the usual hour
								defaultTime="18:00"
								value={field.value}
								onChange={field.onChange}
								disabled={isDeleted}
							/>
						)}
					/>
					<Controller
						control={control}
						name="availableAtUtc"
						render={({ field }) => (
							<DateTimeField
								label="Data premiery"
								// a day picked first gets the usual hour
								defaultTime="05:00"
								value={field.value}
								onChange={field.onChange}
								disabled={isDeleted}
							/>
						)}
					/>
				</fieldset>

				<Controller
					control={control}
					name="descriptionFancyContent"
					render={({ field }) => (
						<ContentField
							label="Opis"
							editorTitle="Opis treningu"
							value={field.value}
							onChange={field.onChange}
							imageFolderId="workouts"
							error={error("descriptionFancyContent")}
							disabled={isDeleted || busy}
						/>
					)}
				/>
			</div>
			{json.dialog}
		</Dialog>
	);
}
