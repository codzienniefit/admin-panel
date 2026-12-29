import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import type { ApiIssue } from "@/data/api/errors";
import {
	planSectionsCollection,
	planSectionsSaver,
	planSectionsTarget,
} from "@/data/collections/planSections";
import type { Challenge } from "@/data/schemas/challenge";
import {
	PLAN_SECTIONS_ID,
	type PlanSection,
	type PlanSections,
} from "@/data/schemas/planSections";
import { challengeKind, KIND_LABELS } from "@/domain/challengeRules";
import {
	canBeInSection,
	describeSectionChange,
	issuesOfSection,
	PLAN_SECTION_PLANS_MAX,
	PLAN_SECTION_SUBTITLE_MAX,
	PLAN_SECTION_TITLE_MAX,
} from "@/domain/planSectionRules";
import {
	editedFields,
	previewChange,
	settleChange,
} from "@/features/saving/applyChange";
import { HeldEditsNotice } from "@/features/saving/HeldEditsNotice";
import { useJsonPreview } from "@/features/saving/JsonPreview";
import { useUnsavedGuard } from "@/features/saving/useUnsavedGuard";
import { newId } from "@/lib/ids";
import { Button } from "@/ui/Button";
import { Dialog } from "@/ui/Dialog";
import {
	confirmDiscard,
	EditorPlaceholder,
	MoreActions,
} from "@/ui/EditorParts";
import { STATUS_META } from "@/ui/enums";
import { Field, TextField } from "@/ui/Field";
import { IssuesNotice, placeIssues } from "@/ui/formIssues";
import { OrderedSelect } from "@/ui/OrderedSelect";
import type { SelectOption } from "@/ui/Select";
import { whileBusy } from "@/ui/tasks";
import {
	applySectionsChange,
	confirmIfLive,
	issuesAfter,
	type PlanSectionsData,
	usePlanSections,
	usePlanSectionsFailure,
} from "./usePlanSections";

interface SectionEditorProps {
	/** null adds a new section, at the end of the list. */
	sectionId: string | null;
	onClose: () => void;
}

export function SectionEditor(props: SectionEditorProps) {
	const failure = usePlanSectionsFailure();
	// The page under this says so, and has the button to try again.
	return failure ? null : <LoadedSectionEditor {...props} />;
}

function LoadedSectionEditor({ sectionId, onClose }: SectionEditorProps) {
	const data = usePlanSections();
	const section = data?.document.sections.find((item) => item.id === sectionId);

	if (!data || (sectionId && !section)) {
		return (
			<EditorPlaceholder
				loading={!data}
				missingTitle="Nie ma takiej sekcji"
				missingText="Ta sekcja nie istnieje albo ktoś ją usunął. Wybierz sekcję z listy."
				onClose={onClose}
			/>
		);
	}
	return (
		<SectionForm
			key={section?.id ?? "new"}
			data={data}
			section={section ?? null}
			onClose={onClose}
		/>
	);
}

interface FormValues {
	title: string;
	subtitle: string;
	planIds: string[];
}
const FIELDS = ["title", "subtitle", "planIds"] as const;

const fromSection = (section: PlanSection | null): FormValues => ({
	title: section?.title ?? "",
	subtitle: section?.subtitle ?? "",
	planIds: section?.planIds ?? [],
});

/** What is stored of the form: no space around texts, an empty one as none. */
const toFields = (values: FormValues) => ({
	title: values.title.trim(),
	subtitle: values.subtitle.trim() || null,
	planIds: values.planIds,
});

/** A plan as an option: what kind it is, and its status when it is not out. */
const planOption = (plan: Challenge): SelectOption => ({
	value: plan.id,
	label: plan.title,
	hint: [
		plan.id,
		KIND_LABELS[challengeKind(plan)],
		plan.status === "published" ? null : STATUS_META[plan.status].label,
	]
		.filter(Boolean)
		.join(" · "),
});

const UNSAVED = "Zmiany w tej sekcji nie zostały zapisane.";

function SectionForm({
	data,
	section,
	onClose: closeEditor,
}: {
	data: PlanSectionsData;
	section: PlanSection | null;
	onClose: () => void;
}) {
	const { document, plans } = data;
	const [id] = useState(() => section?.id ?? newId("s"));
	const form = useForm<FormValues>({ defaultValues: fromSection(section) });
	const { control, register, formState } = form;
	const [busy, setBusy] = useState(false);
	const [problems, setProblems] = useState<readonly ApiIssue[]>([]);
	const leave = useUnsavedGuard(formState.isDirty, UNSAVED);
	const onClose = () => {
		leave();
		closeEditor();
	};

	/** The form's edits laid on the list: only what was changed here. */
	const change = (draft: PlanSections) => {
		const fields = toFields(form.getValues());
		if (!section) {
			draft.sections.push({ id, ...fields });
			return;
		}
		const target = draft.sections.find((item) => item.id === id);
		if (target) {
			const opened = form.formState.defaultValues as FormValues;
			Object.assign(target, editedFields(toFields(opened), fields));
		}
	};

	const show = (issues: readonly ApiIssue[]) => {
		const at = document.sections.findIndex((item) => item.id === id);
		const index = at === -1 ? document.sections.length : at;
		setProblems(placeIssues(form, FIELDS, issuesOfSection(issues, index)));
	};

	const save = async () => {
		form.clearErrors();
		setProblems([]);
		const issues = issuesAfter(data, change);
		if (issues.length > 0) {
			show(issues);
			return;
		}
		const sure = await confirmIfLive(
			document,
			section
				? "Użytkownicy od razu zobaczą tę sekcję po zmianach."
				: "Użytkownicy od razu zobaczą nową sekcję, na końcu ekranu planów.",
		);
		if (!sure) return;
		const result = await whileBusy(setBusy, () =>
			settleChange(() =>
				applySectionsChange(
					data,
					change,
					section ? "Sekcja zapisana" : "Sekcja dodana",
				),
			),
		);
		// null: the notice at the top of the form says what happened
		if (!result) return;
		if (result.ok) onClose();
		else show(result.issues);
	};

	const requestClose = async () => {
		if (await confirmDiscard(formState.isDirty && !busy, UNSAVED)) onClose();
	};

	const json = useJsonPreview("sekcji planów", () =>
		previewChange(planSectionsTarget, document, change),
	);

	// Plans that can be added, and the ones already here whatever became of
	// them, so that they show under their names.
	const kept = new Set(section?.planIds ?? []);
	const options = [...plans.values()]
		.filter((plan) => canBeInSection(plan) || kept.has(plan.id))
		.sort((a, b) => a.title.localeCompare(b.title, "pl"))
		.map(planOption);
	const error = (field: keyof FormValues) => formState.errors[field]?.message;

	return (
		<Dialog
			open
			onClose={() => void requestClose()}
			title={section ? section.title : "Nowa sekcja"}
			description={
				section
					? undefined
					: "Dojdzie na końcu listy. Kolejność sekcji zmienisz potem na liście."
			}
			size="lg"
			footer={
				<>
					<MoreActions actions={[json.action]} />
					<Button size="md" onClick={() => void requestClose()}>
						Anuluj
					</Button>
					<Button
						size="md"
						variant="primary"
						disabled={busy}
						onClick={() => void save()}
					>
						{busy ? "Zapisywanie…" : section ? "Zapisz zmiany" : "Dodaj sekcję"}
					</Button>
				</>
			}
		>
			<form
				noValidate
				onSubmit={(event) => {
					event.preventDefault();
					void save();
				}}
				className="flex flex-col gap-5"
			>
				<HeldEditsNotice
					saver={planSectionsSaver}
					id={PLAN_SECTIONS_ID}
					describe={(location) =>
						describeSectionChange(location, document.sections)
					}
					onResolved={(resolved) => {
						if (resolved === "mine") {
							onClose();
							return;
						}
						const stored = planSectionsCollection
							.get(PLAN_SECTIONS_ID)
							?.sections.find((item) => item.id === id);
						if (stored) form.reset(fromSection(stored));
					}}
				/>
				<IssuesNotice title="Nie można zapisać" issues={problems} />
				<fieldset disabled={busy} className="flex min-w-0 flex-col gap-4">
					<TextField
						label="Tytuł"
						required
						hint={`Nagłówek sekcji w aplikacji. Najwyżej ${PLAN_SECTION_TITLE_MAX} znaków.`}
						error={error("title")}
						autoComplete="off"
						{...register("title")}
					/>
					<TextField
						label="Podtytuł"
						hint={`Linia pod tytułem, można zostawić puste. Najwyżej ${PLAN_SECTION_SUBTITLE_MAX} znaków.`}
						error={error("subtitle")}
						autoComplete="off"
						{...register("subtitle")}
					/>
					<Controller
						control={control}
						name="planIds"
						render={({ field }) => (
							<Field
								label="Plany"
								required
								hint="W tej kolejności pokaże je aplikacja. Szkic albo ukryty plan pojawi się w sekcji dopiero po opublikowaniu. Ten sam plan może być w kilku sekcjach."
								error={error("planIds")}
							>
								{({ invalid }) => (
									<OrderedSelect
										label="Plany"
										options={options}
										value={field.value}
										onChange={field.onChange}
										max={PLAN_SECTION_PLANS_MAX}
										emptyText="Nie ma jeszcze żadnego planu."
										disabled={busy}
										invalid={invalid}
									/>
								)}
							</Field>
						)}
					/>
				</fieldset>
			</form>
			{json.dialog}
		</Dialog>
	);
}
