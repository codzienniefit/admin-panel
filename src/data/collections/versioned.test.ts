import { describe, expect, it, vi } from "vitest";
import { ApiError } from "@/data/api/errors";
import {
	CREATE_UNKNOWN,
	createVersionedCollection,
	outcomeUnknown,
} from "./versioned";

interface Row {
	id: string;
	etag: string;
	title: string;
}

// A create names no id the backend could recognise a second time. When its
// answer is lost the row may exist anyway, so the person is told to look at
// the list (read again) before trying once more, never just "try again".

describe("outcomeUnknown", () => {
	it("is unknown after no answer, a server error or something that is not an API error", () => {
		expect(outcomeUnknown(new ApiError("network", "x"))).toBe(true);
		expect(outcomeUnknown(new ApiError("server", "x"))).toBe(true);
		expect(outcomeUnknown(new TypeError("x"))).toBe(true);
	});

	it("is known after a refusal: nothing was written", () => {
		for (const kind of ["validation", "conflict", "notFound"] as const) {
			expect(outcomeUnknown(new ApiError(kind, "x"))).toBe(false);
		}
	});
});

describe("create", () => {
	let n = 0;
	function setUp(stored: Row[]) {
		const list = vi.fn(async () => stored.map((row) => ({ ...row })));
		const versioned = createVersionedCollection<Row>({
			name: `versioned-test-${++n}`,
			list,
			save: async (item) => item,
		});
		return { ...versioned, list };
	}

	it("adds what the server made", async () => {
		const { create, collection } = setUp([]);
		await collection.preload();

		const saved = await create(async () => ({
			id: "W9",
			etag: "1",
			title: "Nowy",
		}));

		expect(saved.id).toBe("W9");
		expect(collection.get("W9")?.title).toBe("Nowy");
	});

	it("after a lost answer, says it may be saved and reads the list again, where the row may already be", async () => {
		const stored: Row[] = [];
		const { create, collection, list } = setUp(stored);
		await collection.preload();
		const reads = list.mock.calls.length;

		const failure = create(async () => {
			// the row was written, then the answer was lost
			stored.push({ id: "W9", etag: "1", title: "Nowy" });
			throw new ApiError("server", "Bad gateway", {
				status: 502,
				details: "trace 1",
			});
		});

		await expect(failure).rejects.toMatchObject({
			kind: "server",
			status: 502,
			message: `${CREATE_UNKNOWN} (trace 1)`,
		});
		await vi.waitFor(() => expect(list.mock.calls.length).toBe(reads + 1));
		await vi.waitFor(() => expect(collection.get("W9")?.title).toBe("Nowy"));
	});

	it("passes a refusal on as it is, without reading the list again", async () => {
		const { create, collection, list } = setUp([]);
		await collection.preload();
		const reads = list.mock.calls.length;
		const refusal = new ApiError("validation", "Nazwa jest wymagana");

		await expect(create(async () => Promise.reject(refusal))).rejects.toBe(
			refusal,
		);
		expect(list.mock.calls.length).toBe(reads);
	});
});
