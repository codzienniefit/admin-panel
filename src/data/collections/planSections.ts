import { api } from "@/data/api";
import type { PlanSections } from "@/data/schemas/planSections";
import { createVersionedCollection } from "./versioned";

// The rows of the app's plans screen: a collection with exactly one row (the
// whole ordered list), so that it is read, saved and merged like everything
// else.
const planSections = createVersionedCollection<PlanSections>({
	name: "planSections",
	list: async () => [await api.planSections.get()],
	save: (document, options) => api.planSections.save(document, options),
});

export const planSectionsCollection = planSections.collection;
export const planSectionsSaver = planSections.saver;
export const planSectionsTarget = planSections.target;

if (import.meta.hot) {
	import.meta.hot.accept(() => window.location.reload());
}
