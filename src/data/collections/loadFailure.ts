import type { QueryState } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";
import { createStore } from "@/lib/store";
import { queryClient } from "./queryClient";

// A list that could not be loaded at all. After a failed first load a
// collection reports itself ready and empty, which a screen cannot tell from
// "there is nothing here yet"; this can.
//
// Such a collection stays failed for good: a refetch brings the data and no
// live query ever shows it. It has to be started again (`loadAgain`), and so
// do the live queries that were reading it. Screens read through `useRows`,
// which does that in place: a form open at the time keeps what was typed.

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

const stateOf = (collection: { id: string }) =>
	queryClient.getQueryState([collection.id]);

/** The first failure among these collections; null when there is none. */
export function useLoadFailure(
	...collections: ReadonlyArray<{ id: string }>
): Error | null {
	return useSyncExternalStore(subscribe, () => {
		for (const collection of collections) {
			const failure = failureOf(stateOf(collection));
			if (failure) return failure;
		}
		return null;
	});
}

/** Whether the collection's list has ever arrived. */
export function useHasLoaded(collection: { id: string }): boolean {
	return useSyncExternalStore(
		subscribe,
		() => stateOf(collection)?.data !== undefined,
	);
}

/** How many times each collection was started again, by id. */
export const restarts = createStore<Readonly<Record<string, number>>>({});

export interface Loadable {
	/** Also its query key (versioned.ts). */
	id: string;
	cleanup(options: { dependents: true }): Promise<void>;
	preload(): Promise<void>;
}

/**
 * Starts again each of these collections that failed to load, and throws if
 * one fails again. One that has its data is left alone: nothing on screen or
 * being saved is lost.
 */
export async function loadAgain(
	...collections: readonly Loadable[]
): Promise<void> {
	await Promise.all(
		collections.map(async (collection) => {
			const queryKey = [collection.id];
			if (!failureOf(stateOf(collection))) return;
			// its live queries failed with it, and would never recover either
			await collection.cleanup({ dependents: true });
			queryClient.removeQueries({ queryKey, exact: true });
			restarts.set((all) => ({
				...all,
				[collection.id]: (all[collection.id] ?? 0) + 1,
			}));
			await collection.preload();
			const failure = failureOf(stateOf(collection));
			if (failure) throw failure;
		}),
	);
}

/**
 * Fetches each of these collections again, all at once: what "Odśwież" does.
 * One that never loaded is started again.
 */
export const refreshing =
	(
		...collections: ReadonlyArray<
			Loadable & {
				utils: {
					refetch: (options: { throwOnError: true }) => Promise<unknown>;
				};
			}
		>
	): (() => Promise<unknown>) =>
	() =>
		Promise.all(
			collections.map((collection) =>
				failureOf(stateOf(collection))
					? loadAgain(collection)
					: // Without it a refetch that failed ends like one that worked,
						// and the old list would pass for the current one.
						collection.utils.refetch({ throwOnError: true }),
			),
		);
