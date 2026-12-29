import { useLiveQuery } from "@tanstack/react-db";
import { challengesCollection } from "@/data/collections/challenges";
import { loadAgain, useLoadFailure } from "@/data/collections/loadFailure";
import {
	planSectionsCollection,
	planSectionsTarget,
} from "@/data/collections/planSections";
import type { Challenge } from "@/data/schemas/challenge";
import type { PlanSections } from "@/data/schemas/planSections";
import { planSectionsIssues } from "@/domain/planSectionRules";
import { applyChange, type ChangeResult } from "@/features/saving/applyChange";
import { confirm } from "@/ui/confirm";

export interface PlanSectionsData {
	document: PlanSections;
	/** Every challenge by id: what the names, the statuses and the rules need. */
	plans: ReadonlyMap<string, Challenge>;
}

/**
 * Why the sections cannot be shown. The plans count too: without them every
 * plan of every section would look as if it no longer existed.
 */
export function usePlanSectionsFailure(): Error | null {
	const sections = useLoadFailure(planSectionsCollection);
	const plans = useLoadFailure(challengesCollection);
	return sections ?? plans;
}

/** Loads again whichever of the two did not load. */
export const loadPlanSectionsAgain = () =>
	loadAgain(planSectionsCollection, challengesCollection);

/** The sections with the plans they name; undefined until both have loaded. */
export function usePlanSections(): PlanSectionsData | undefined {
	const sections = useLiveQuery({
		query: (q) => q.from({ sections: planSectionsCollection }),
	});
	const challenges = useLiveQuery({
		query: (q) => q.from({ challenge: challengesCollection }),
	});
	const document = sections.data?.[0];
	if (!document || sections.isLoading || challenges.isLoading) return undefined;
	return {
		document,
		plans: new Map((challenges.data ?? []).map((plan) => [plan.id, plan])),
	};
}

/** Every problem the list would have with this change made. */
export function issuesAfter(
	{ document, plans }: PlanSectionsData,
	change: (draft: PlanSections) => void,
) {
	const candidate = structuredClone(document);
	change(candidate);
	return planSectionsIssues(candidate.sections, {
		plans,
		stored: document.sections,
		source: document.source,
	});
}

/** Changes the list, checked by its rules. */
export function applySectionsChange(
	data: PlanSectionsData,
	change: (draft: PlanSections) => void,
	done: string,
): Promise<ChangeResult> {
	return applyChange(planSectionsTarget, data.document, change, {
		issuesOf: (candidate) =>
			planSectionsIssues(candidate.sections, {
				plans: data.plans,
				stored: data.document.sections,
				source: data.document.source,
			}),
		done,
		labels: { sections: "lista sekcji" },
	});
}

/**
 * Asked before a save people using the app will see. While the app shows
 * the rows from the backend's code, a save changes nothing for them.
 */
export async function confirmIfLive(
	document: PlanSections,
	description: string,
): Promise<boolean> {
	if (document.source !== "panel") return true;
	return confirm({
		title: "Zapisać zmiany w aplikacji?",
		description,
		confirmLabel: "Zapisz",
	});
}
