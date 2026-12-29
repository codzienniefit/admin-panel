import {
	type Collection,
	type NonSingleResult,
	useLiveQuery,
} from "@tanstack/react-db";
import { restarts, useHasLoaded } from "@/data/collections/loadFailure";
import { useStore } from "@/lib/store";

/**
 * Every row of a collection, kept up to date. How screens read a list.
 *
 * `isLoading` stays true for a list that failed to load: its rows are not
 * known, and must not pass for "there are none". Such a screen also shows
 * `useLoadFailed`; after a retry the rows arrive here by themselves.
 */
export function useRows<
	T extends object,
	// biome-ignore lint/suspicious/noExplicitAny: each collection has its own utils
	U extends Record<string, any>,
>(collection: Collection<T, string | number, U> & NonSingleResult) {
	const start = useStore(restarts)[collection.id] ?? 0;
	const hasLoaded = useHasLoaded(collection);
	// The key changes when the collection is started again: the live query
	// that failed with it never recovers, so a new one takes its place.
	const live = useLiveQuery({
		queryKey: ["rows", collection.id, start],
		query: (q) => q.from({ row: collection }),
	});
	const rows = live.data as unknown as readonly T[] | undefined;
	return { data: rows, isLoading: live.isLoading || !hasLoaded };
}
