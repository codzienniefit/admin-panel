import { describe, expect, it } from "vitest";
import { UNSAVED_ETAG } from "@/data/schemas/planning";
import { blankPlanSections } from "@/data/schemas/planSections";
import { canBeInSection } from "@/domain/planSectionRules";
import { createStore } from "@/lib/store";
import { defaultMockControls, type MockControls } from "./controls";
import { createMockApi } from "./index";

async function setup() {
	const controls = createStore<MockControls>({
		...defaultMockControls,
		minLatencyMs: 0,
		maxLatencyMs: 0,
	});
	const api = createMockApi({ controls, sleep: async () => {}, storage: null });
	const plans = (await api.challenges.list())
		.filter(canBeInSection)
		.map((challenge) => challenge.id);
	const section = (id: string, planIds = plans.slice(0, 2)) => ({
		id,
		title: `Sekcja ${id}`,
		subtitle: null,
		planIds,
	});
	const saveFirst = () =>
		api.planSections.save(
			{ ...blankPlanSections(), sections: [section("s-1"), section("s-2")] },
			{ etag: UNSAVED_ETAG },
		);
	return { api, controls, section, saveFirst };
}

describe("plan sections contract", () => {
	it("is empty until it is saved for the first time, then keeps the order", async () => {
		const { api, saveFirst } = await setup();
		expect(await api.planSections.get()).toEqual(blankPlanSections());

		const saved = await saveFirst();

		expect(saved.etag).not.toBe(UNSAVED_ETAG);
		expect(await api.planSections.get()).toEqual(saved);
		expect(saved.sections.map((section) => section.id)).toEqual(["s-1", "s-2"]);
	});

	it("refuses a save based on an old version, the first one included", async () => {
		const { api, saveFirst } = await setup();
		const saved = await saveFirst();

		await expect(saveFirst()).rejects.toMatchObject({
			kind: "conflict",
			current: { etag: saved.etag },
		});
		await api.planSections.save(saved, { etag: saved.etag });
		await expect(
			api.planSections.save(saved, { etag: saved.etag }),
		).rejects.toMatchObject({ kind: "conflict" });
	});

	it("refuses what the rules refuse", async () => {
		const { api, section } = await setup();
		await expect(
			api.planSections.save(
				{ ...blankPlanSections(), sections: [section("s-1", ["C404"])] },
				{ etag: UNSAVED_ETAG },
			),
		).rejects.toMatchObject({
			kind: "validation",
			issues: [expect.objectContaining({ path: "sections.0.planIds.0" })],
		});
	});

	it("says the app shows the panel's list only when switched over and not empty", async () => {
		const { api, controls, saveFirst } = await setup();
		controls.set((c) => ({ ...c, planSectionsSource: "panel" }));
		expect((await api.planSections.get()).source).toBe("code");

		const saved = await saveFirst();
		expect(saved.source).toBe("panel");
		await expect(
			api.planSections.save({ ...saved, sections: [] }, { etag: saved.etag }),
		).rejects.toMatchObject({ kind: "validation" });
	});
});
