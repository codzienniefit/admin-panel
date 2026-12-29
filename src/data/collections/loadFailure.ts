import type { QueryState } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";
import { queryClient } from "./queryClient";

// A list that could not be loaded at all. After a failed first load a
// collection reports itself ready and empty, which a screen cannot tell from
// "there is nothing here yet"; this can.
//
// Such a collection stays failed for good: a refetch brings the data and no
// live query ever shows it. It has to be started again (`loadAgain`), and so
// do the live queries that were reading it: a screen shows the failure
// INSTEAD of the component that holds them, which then mounts afresh.

/**
 * What went wrong with a load that brought nothing; null while it is still
 * loading, and when there is data (also data from before a refresh that
 * failed: that stays on screen).
 */
export function failureOf(
	state:
		| Pick<QueryState, "status" | "fetchStatus" | "data" | "error">
		| undefined,
): Error | null {
	return state?.status === "error" &&
		state.fetchStatus === "idle" &&
		state.data === undefined
		? state.error
		: null;
}

const subscribe = (changed: () => void) =>
	queryClient.getQueryCache().subscribe(changed);

/** The failure to load a collection; null when there is none. */
export function useLoadFailure(collection: { id: string }): Error | null {
	return useSyncExternalStore(subscribe, () =>
		failureOf(queryClient.getQueryState([collection.id])),
	);
}

interface Loadable {
	/** Also its query key (versioned.ts). */
	id: string;
	cleanup(options: { dependents: true }): Promise<void>;
	preload(): Promise<void>;
}

/**
 * Starts again each of these collections that failed to load. One that has
 * its data is left alone: nothing on screen or being saved is lost.
 */
export async function loadAgain(...collections: Loadable[]): Promise<void> {
	await Promise.all(
		collections.map(async (collection) => {
			const queryKey = [collection.id];
			if (!failureOf(queryClient.getQueryState(queryKey))) return;
			// its live queries failed with it, and would never recover either
			await collection.cleanup({ dependents: true });
			queryClient.removeQueries({ queryKey, exact: true });
			await collection.preload();
		}),
	);
}
