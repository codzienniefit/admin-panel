import { plannerSettingsCollection } from "@/data/collections/settings";
import type { PlannerSettings } from "@/data/schemas/settings";
import { useRows } from "@/features/loading/useRows";

/** The planner's shared settings; undefined until they have loaded. */
export function usePlannerSettings(): PlannerSettings | undefined {
	const { data } = useRows(plannerSettingsCollection);
	return data?.[0];
}
