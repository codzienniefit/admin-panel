import type { ApiClient } from "@/data/api/types";
import type { Challenge } from "@/data/schemas/challenge";
import {
	blankPlanSections,
	PLAN_SECTIONS_ID,
	type PlanSections,
	planSectionsSchema,
} from "@/data/schemas/planSections";
import { planSectionsIssues } from "@/domain/planSectionRules";
import { copy, disagree, type MockKernel } from "./kernel";

// The rows of the app's plans screen. Empty at first, as in Produkcja before
// anyone saves them. Which rows "the app" shows is a control of the sample
// data (account menu → "Dane testowe…"): in Produkcja it is a setting of the
// backend that the panel cannot change.

type StoredSections = PlanSections & { updatedAtUtc: string };

interface Deps {
	source(): PlanSections["source"];
	challenges(): Challenge[];
}

export function planSectionsApi(
	kernel: MockKernel,
	deps: Deps,
): ApiClient["planSections"] {
	const table = kernel.table<StoredSections>(
		"planSections",
		() => [],
		(document) => document.id,
	);
	/** As the backend: an empty list is never what the app is served. */
	const served = (document: PlanSections): PlanSections =>
		planSectionsSchema.parse({
			...copy(document),
			source: document.sections.length > 0 ? deps.source() : "code",
		});

	return {
		async get() {
			await kernel.reading();
			return served(table.get(PLAN_SECTIONS_ID) ?? blankPlanSections());
		},
		async save(document, options) {
			await kernel.latency();
			kernel.takeFailure();
			const incoming: StoredSections = {
				...planSectionsSchema.parse(copy(document)),
				updatedAtUtc: kernel.now(),
			};
			const stored = table.get(PLAN_SECTIONS_ID);
			if (stored) {
				kernel.takeConcurrentChange<StoredSections>(stored, incoming, {
					otherField: (row) => {
						const last = row.sections.at(-1);
						if (last) last.subtitle = "Podtytuł innego admina";
					},
					sameFields: disagreeOnSections,
				});
			}
			kernel.checkEtag(stored, options.etag);
			kernel.reject(
				planSectionsIssues(incoming.sections, {
					plans: new Map(deps.challenges().map((c) => [c.id, c])),
					stored: stored?.sections ?? [],
					source: deps.source(),
				}),
			);
			return served(kernel.store(table, { ...incoming, id: PLAN_SECTIONS_ID }));
		},
	};
}

/** Another admin's version of the very sections being saved. */
function disagreeOnSections(stored: PlanSections, incoming: PlanSections) {
	for (const theirs of incoming.sections) {
		const ours = stored.sections.find((section) => section.id === theirs.id);
		if (!ours) continue;
		const plans = ours.planIds;
		disagree(ours, theirs);
		// "inny-admin" is no plan: the order is what they disagree on instead
		ours.planIds = [...plans].reverse();
	}
}
