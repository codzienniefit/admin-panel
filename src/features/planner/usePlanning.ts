import { planningCollection } from "@/data/collections/planning";
import type { Planning } from "@/data/schemas/planning";
import { useRows } from "@/features/loading/useRows";

/** The planning document of one challenge; undefined until it has loaded. */
export function usePlanning(challengeId: string): Planning | undefined {
	const { data } = useRows(planningCollection);
	return data?.find((planning) => planning.id === challengeId);
}

/** Every planning document, by challenge id. */
export function usePlanningById(): ReadonlyMap<string, Planning> {
	const { data } = useRows(planningCollection);
	return new Map((data ?? []).map((planning) => [planning.id, planning]));
}
