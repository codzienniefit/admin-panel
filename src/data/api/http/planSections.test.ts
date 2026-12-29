import { describe, expect, it } from "vitest";
import { ALL_CAPABILITIES } from "@/data/api/capabilities";
import { UNSAVED_ETAG } from "@/data/schemas/planning";
import { blankPlanSections } from "@/data/schemas/planSections";
import { planSectionsArea, toPlanSections } from "./planSections";
import {
	conflictReply,
	type FakeBackend,
	fakeBackend,
	json,
	production,
	validationReply,
} from "./testSupport";

// `panel/manageWorkoutPlanSections` as the backend answers it
// (src/handlers/admin/manageWorkoutPlanSectionsHandler.ts,
// WorkoutPlanSectionsAdminDto).

const PATH = "manageWorkoutPlanSections";
const ETAG = `W/"datetime'2026-12-29T10%3A00%3A00.0000001Z'"`;

const wire = (change: Record<string, unknown> = {}) => ({
	etag: ETAG,
	sections: [
		{ id: "s-1", title: "Dla biegaczy", subtitle: null, planIds: ["C1", "C2"] },
	],
	source: "code",
	updatedAtUtc: "2026-12-29T10:00:00.000Z",
	...change,
});

const area = (backend: FakeBackend, caps = ALL_CAPABILITIES) =>
	planSectionsArea(backend.transport, caps);

describe("plan sections: reading", () => {
	it("reads the list with the backend's version and what the app shows", async () => {
		const backend = fakeBackend().on(
			"GET",
			PATH,
			json(wire({ source: "panel" })),
		);

		expect(await area(backend).get()).toMatchObject({
			etag: ETAG,
			source: "panel",
			sections: [{ id: "s-1", planIds: ["C1", "C2"] }],
		});
	});

	it("reads a list nobody has saved yet as an empty one", async () => {
		const backend = fakeBackend().on(
			"GET",
			PATH,
			json({ etag: null, sections: [], source: "code", updatedAtUtc: null }),
		);

		expect(await area(backend).get()).toEqual(blankPlanSections());
	});
});

describe("plan sections: writing", () => {
	it("says that nothing was saved yet with the first save, and names no version", async () => {
		const backend = fakeBackend().on("POST", PATH, json(wire()));
		const document = {
			...blankPlanSections(),
			sections: toPlanSections(wire()).sections,
		};

		const saved = await area(backend).save(document, { etag: UNSAVED_ETAG });

		const request = backend.only("POST", PATH);
		expect(request.headers["if-match"]).toBeUndefined();
		expect(request.body).toEqual({ etag: null, sections: wire().sections });
		expect(saved.etag).toBe(ETAG);
	});

	it("names the version from then on, and never sends what the server sets", async () => {
		const backend = fakeBackend().on("POST", PATH, json(wire()));

		await area(backend).save(toPlanSections(wire()), { etag: ETAG });

		const request = backend.only("POST", PATH);
		expect(request.headers["if-match"]).toBe(ETAG);
		expect(request.body).toEqual({ sections: wire().sections });
	});

	it("sends back a field of a section it does not know", async () => {
		const backend = fakeBackend().on("POST", PATH, json(wire()));
		const newer = wire({
			sections: [{ ...wire().sections[0], color: "red" }],
		});

		await area(backend).save(toPlanSections(newer), { etag: ETAG });

		expect(backend.only("POST", PATH).body).toEqual({
			sections: newer.sections,
		});
	});

	it("hands a conflict on with the list as stored now", async () => {
		const backend = fakeBackend().on(
			"POST",
			PATH,
			conflictReply("Ktoś zmienił sekcje", wire({ etag: 'W/"2"' })),
		);

		await expect(
			area(backend).save(toPlanSections(wire()), { etag: ETAG }),
		).rejects.toMatchObject({
			kind: "conflict",
			current: { etag: 'W/"2"', sections: [{ id: "s-1" }] },
		});
	});

	it("puts the backend's problems on their fields", async () => {
		const backend = fakeBackend().on(
			"POST",
			PATH,
			validationReply([
				{ path: "sections.0.title", code: "REQUIRED", message: "x" },
			]),
		);

		await expect(
			area(backend).save(toPlanSections(wire()), { etag: ETAG }),
		).rejects.toMatchObject({
			kind: "validation",
			issues: [{ path: "sections.0.title", message: "x" }],
		});
	});

	it("costs no request while the section is closed in Produkcja", async () => {
		const backend = fakeBackend();

		await expect(
			area(backend, production()).save(toPlanSections(wire()), { etag: ETAG }),
		).rejects.toMatchObject({ kind: "validation" });
		expect(backend.requests).toEqual([]);
	});
});
