import { useState } from "react";
import { challengesCollection } from "@/data/collections/challenges";
import { refreshing } from "@/data/collections/loadFailure";
import {
	planSectionsCollection,
	planSectionsSaver,
} from "@/data/collections/planSections";
import type { Challenge } from "@/data/schemas/challenge";
import {
	PLAN_SECTIONS_ID,
	type PlanSection,
	type PlanSectionsSource,
} from "@/data/schemas/planSections";
import {
	describeSectionChange,
	PLAN_SECTIONS_MAX,
	shownPlans,
} from "@/domain/planSectionRules";
import { plural } from "@/domain/text";
import { saveOrToast } from "@/features/saving/applyChange";
import { HeldEditsNotice } from "@/features/saving/HeldEditsNotice";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { confirm } from "@/ui/confirm";
import { EmptyState } from "@/ui/EmptyState";
import { Loading } from "@/ui/Loading";
import { Notice } from "@/ui/Notice";
import { Page } from "@/ui/Page";
import { whileBusy } from "@/ui/tasks";
import { PlanRow } from "./PlanRow";
import { SectionOrderDialog } from "./SectionOrderDialog";
import {
	applySectionsChange,
	usePlanSections,
	usePlanSectionsFailed,
} from "./usePlanSections";

interface PlanSectionsPageProps {
	onOpen: (sectionId: string) => void;
	onCreate: () => void;
}

/** The rows of the app's plans screen, in the order the app shows them. */
export function PlanSectionsPage({ onOpen, onCreate }: PlanSectionsPageProps) {
	const data = usePlanSections();
	const failed = usePlanSectionsFailed();
	const [ordering, setOrdering] = useState(false);
	const [busy, setBusy] = useState(false);
	const sections = data?.document.sections ?? [];

	const remove = async (section: PlanSection) => {
		if (!data) return;
		const sure = await confirm({
			title: `Usunąć sekcję „${section.title}”?`,
			description:
				data.document.source === "panel"
					? "Zniknie z aplikacji od razu. Same plany zostają: nadal można je znaleźć w wyszukiwarce i filtrach."
					: "Same plany zostają.",
			confirmLabel: "Usuń sekcję",
			destructive: true,
		});
		if (!sure) return;
		await whileBusy(setBusy, () =>
			saveOrToast("Nie można usunąć", () =>
				applySectionsChange(
					data,
					(draft) => {
						draft.sections = draft.sections.filter(
							(item) => item.id !== section.id,
						);
					},
					"Sekcja usunięta",
				),
			),
		);
	};

	return (
		<Page
			title="Sekcje planów"
			description="Poziome rzędy na ekranie planów w aplikacji: jakie są, w jakiej kolejności i które plany pokazują."
			onRefresh={refreshing(planSectionsCollection, challengesCollection)}
			action={
				<Button
					variant="primary"
					size="md"
					disabled={!data || sections.length >= PLAN_SECTIONS_MAX}
					onClick={onCreate}
				>
					Nowa sekcja
				</Button>
			}
		>
			{failed ? (
				failed
			) : !data ? (
				<Loading />
			) : (
				<div className="flex flex-col gap-4">
					<SourceNotice source={data.document.source} />
					<HeldEditsNotice
						saver={planSectionsSaver}
						id={PLAN_SECTIONS_ID}
						describe={(location) => describeSectionChange(location, sections)}
					/>
					{sections.length === 0 ? (
						<EmptyState
							title="Nie ma jeszcze żadnej sekcji"
							action={
								<Button variant="primary" onClick={onCreate}>
									Nowa sekcja
								</Button>
							}
						>
							Sekcja to tytuł i lista planów, np. „Dla początkujących”.
						</EmptyState>
					) : (
						<>
							<div className="flex flex-wrap items-center justify-between gap-2">
								<p className="text-xs text-muted">
									{plural(sections.length, "sekcja", "sekcje", "sekcji")}
								</p>
								{sections.length > 1 && (
									<Button disabled={busy} onClick={() => setOrdering(true)}>
										Zmień kolejność…
									</Button>
								)}
							</div>
							<ol
								aria-label="Sekcje w kolejności z aplikacji"
								className="flex flex-col gap-3"
							>
								{sections.map((section, index) => (
									<li key={section.id}>
										<SectionCard
											section={section}
											position={index + 1}
											plans={data.plans}
											busy={busy}
											onEdit={() => onOpen(section.id)}
											onRemove={() => void remove(section)}
										/>
									</li>
								))}
							</ol>
						</>
					)}
				</div>
			)}
			{data && ordering && (
				<SectionOrderDialog data={data} onClose={() => setOrdering(false)} />
			)}
		</Page>
	);
}

/** Whether anyone using the app sees what is set here. */
function SourceNotice({ source }: { source: PlanSectionsSource }) {
	return source === "panel" ? (
		<Notice tone="green" title="Aplikacja pokazuje te sekcje">
			Każda zapisana zmiana jest od razu widoczna dla użytkowników.
		</Notice>
	) : (
		<Notice tone="amber" title="Aplikacja nie pokazuje jeszcze tych sekcji">
			Na razie widać w niej sekcje zapisane na stałe w kodzie; tutaj ich nie ma.
			Ułóż sekcje w panelu, a potem poproś o przełączenie aplikacji na panel. Do
			tego czasu zmiany na tej stronie niczego w aplikacji nie zmienią.
		</Notice>
	);
}

interface SectionCardProps {
	section: PlanSection;
	position: number;
	plans: ReadonlyMap<string, Challenge>;
	busy: boolean;
	onEdit: () => void;
	onRemove: () => void;
}

function SectionCard({
	section,
	position,
	plans,
	busy,
	onEdit,
	onRemove,
}: SectionCardProps) {
	const nothingShown = shownPlans(section, plans).length === 0;
	return (
		<Card className="flex flex-col gap-3">
			<div className="flex flex-wrap items-start gap-3">
				<div className="min-w-0 flex-1 basis-56">
					<h2 className="font-semibold [overflow-wrap:anywhere]">
						<span className="mr-2 font-mono text-xs font-normal text-muted tabular-nums">
							{position}.
						</span>
						{section.title}
					</h2>
					{section.subtitle && (
						<p className="text-sm text-subtle [overflow-wrap:anywhere]">
							{section.subtitle}
						</p>
					)}
				</div>
				<div className="flex gap-2">
					<Button
						aria-label={`Edytuj sekcję ${section.title}`}
						disabled={busy}
						onClick={onEdit}
					>
						Edytuj
					</Button>
					<Button
						variant="ghost"
						aria-label={`Usuń sekcję ${section.title}`}
						disabled={busy}
						onClick={onRemove}
					>
						Usuń
					</Button>
				</div>
			</div>
			<PlanRow
				label={`Plany w sekcji ${section.title}`}
				planIds={section.planIds}
				plans={plans}
			/>
			{nothingShown && (
				<p className="text-sm text-subtle">
					<span aria-hidden="true">⚠️</span> Aplikacja pominie tę sekcję: żaden z
					jej planów nie jest w niej widoczny.
				</p>
			)}
		</Card>
	);
}
