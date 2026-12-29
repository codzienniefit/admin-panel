import { createLiveQueryCollection } from "@tanstack/react-db";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { failureOf, loadAgain, refreshing, restarts } from "./loadFailure";
import { queryClient } from "./queryClient";
import { createVersionedCollection } from "./versioned";

const error = new Error("nie działa");

describe("a list that could not be loaded", () => {
	const failed = {
		status: "error",
		fetchStatus: "idle",
		data: undefined,
		error,
	} as const;

	it("is a failure once nothing came and nobody is trying any more", () => {
		expect(failureOf(failed)).toBe(error);
	});

	it("is not one while it loads", () => {
		expect(failureOf(undefined)).toBeNull();
		expect(
			failureOf({ ...failed, status: "pending", fetchStatus: "fetching" }),
		).toBeNull();
	});

	it("is not one when a refresh fails over data already on screen", () => {
		expect(failureOf({ ...failed, data: [] })).toBeNull();
	});
});

describe("loading it again", () => {
	beforeEach(() => void vi.useFakeTimers());
	afterEach(() => {
		vi.useRealTimers();
		queryClient.clear();
	});

	const start = (name: string, list: () => Promise<Row[]>) => {
		const { collection } = createVersionedCollection<Row>({
			name,
			list,
			save: async (row) => row,
		});
		return collection;
	};
	type Row = { id: string; etag: string };
	const rows: Row[] = [{ id: "a", etag: "1" }];
	/** What a screen mounted now would show. */
	const screen = (collection: ReturnType<typeof start>) => {
		const live = createLiveQueryCollection({
			query: (q) => q.from({ row: collection }),
		});
		live.subscribeChanges(() => {});
		return live;
	};
	const failureNow = (name: string) =>
		failureOf(queryClient.getQueryState([name]));

	it("brings the data to a screen after a load that failed", async () => {
		const list = vi.fn(async () => rows).mockRejectedValueOnce(error);
		list.mockRejectedValueOnce(error);
		const collection = start("again", list);
		screen(collection);
		await vi.advanceTimersByTimeAsync(2000);
		expect(failureNow("again")).toBe(error);

		await loadAgain(collection);

		expect(failureNow("again")).toBeNull();
		const live = screen(collection);
		await vi.advanceTimersByTimeAsync(10);
		expect(live.size).toBe(1);
	});

	it("leaves alone a collection that has its data", async () => {
		const list = vi.fn(async () => rows);
		const collection = start("fine", list);
		screen(collection);
		await vi.advanceTimersByTimeAsync(10);

		await loadAgain(collection);

		expect(list).toHaveBeenCalledTimes(1);
		expect(collection.size).toBe(1);
	});

	/** A collection whose first load has failed, for good. */
	const failed = async (name: string, list: () => Promise<Row[]>) => {
		const collection = start(name, list);
		screen(collection);
		await vi.advanceTimersByTimeAsync(2000);
		expect(failureNow(name)).toBe(error);
		return collection;
	};

	it("throws when it fails again, and can be tried once more", async () => {
		const list = vi.fn(async (): Promise<Row[]> => {
			throw error;
		});
		const collection = await failed("twice", list);

		const second = expect(loadAgain(collection)).rejects.toBe(error);
		await vi.advanceTimersByTimeAsync(2000);
		await second;

		list.mockImplementation(async () => rows);
		await loadAgain(collection);
		expect(collection.size).toBe(1);
	});

	it("tells the screens reading it to start a new query", async () => {
		const list = vi.fn(async () => rows).mockRejectedValueOnce(error);
		list.mockRejectedValueOnce(error);
		const collection = await failed("told", list);
		expect(restarts.get().told).toBeUndefined();

		await loadAgain(collection);

		expect(restarts.get().told).toBe(1);
	});

	it("is also what a refresh does to a list that never loaded", async () => {
		const list = vi.fn(async () => rows).mockRejectedValueOnce(error);
		list.mockRejectedValueOnce(error);
		const collection = await failed("refreshed", list);

		await refreshing(collection)();

		expect(collection.size).toBe(1);
	});
});
