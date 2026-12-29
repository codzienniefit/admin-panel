import { describe, expect, it } from "vitest";
import type { PlanSection } from "@/data/schemas/planSections";
import {
	canBeInSection,
	describeSectionChange,
	issuesOfSection,
	PLAN_SECTION_PLANS_MAX,
	PLAN_SECTION_SUBTITLE_MAX,
	PLAN_SECTION_TITLE_MAX,
	PLAN_SECTIONS_MAX,
	type PlanInfo,
	type PlanSectionsContext,
	planSectionsIssues,
	shownPlans,
	whyNotShown,
} from "./planSectionRules";

const plan = (id: string, change: Partial<PlanInfo> = {}): PlanInfo => ({
	id,
	title: `Plan ${id}`,
	status: "published",
	liveAtUtc: null,
	...change,
});

const PLANS = new Map(
	[
		plan("C1"),
		plan("C2"),
		plan("CDraft", { status: "draft" }),
		plan("CHidden", { status: "hidden" }),
		plan("CDeleted", { status: "deleted" }),
		plan("CLive", { liveAtUtc: "2026-12-01T00:00:00.000Z" }),
	].map((item) => [item.id, item]),
);

const section = (change: Partial<PlanSection> = {}): PlanSection => ({
	id: "s-1",
	title: "Dla biegaczy",
	subtitle: null,
	planIds: ["C1"],
	...change,
});

const issues = (
	sections: PlanSection[],
	context: Partial<PlanSectionsContext> = {},
) =>
	planSectionsIssues(sections, {
		plans: PLANS,
		stored: [],
		source: "code",
		...context,
	});
const paths = (...args: Parameters<typeof issues>) =>
	issues(...args).map((issue) => issue.path);

describe("planSectionsIssues", () => {
	it("accepts a list with everything in place, up to the limits", () => {
		expect(
			issues([
				section({
					title: "x".repeat(PLAN_SECTION_TITLE_MAX),
					subtitle: "y".repeat(PLAN_SECTION_SUBTITLE_MAX),
				}),
				section({ id: "s-2", planIds: ["C1", "C2"] }),
			]),
		).toEqual([]);
	});

	it("wants a title and at least one plan", () => {
		expect(paths([section({ title: " ", planIds: [] })])).toEqual([
			"sections.0.title",
			"sections.0.planIds",
		]);
	});

	it("refuses texts too long, padded, in two lines or empty", () => {
		expect(
			paths([
				section({
					title: "x".repeat(PLAN_SECTION_TITLE_MAX + 1),
					subtitle: "",
				}),
				section({ id: "s-2", title: " a", subtitle: "a\nb" }),
			]),
		).toEqual([
			"sections.0.title",
			"sections.0.subtitle",
			"sections.1.title",
			"sections.1.subtitle",
		]);
	});

	it("refuses the same id twice, one with odd characters, and too many", () => {
		expect(paths([section(), section(), section({ id: "Zażółć" })])).toEqual([
			"sections.1.id",
			"sections.2.id",
		]);
		expect(
			paths(
				Array.from({ length: PLAN_SECTIONS_MAX + 1 }, (_, n) =>
					section({ id: `s-${n}` }),
				),
			),
		).toEqual(["sections"]);
		const many = Array.from(
			{ length: PLAN_SECTION_PLANS_MAX + 1 },
			(_, n) => `P${n}`,
		);
		expect(
			paths([section({ planIds: many })], {
				plans: new Map(many.map((id) => [id, plan(id)])),
			}),
		).toEqual(["sections.0.planIds"]);
	});

	it("takes drafts and hidden plans, not deleted, live or unknown ones, nor one twice", () => {
		expect(
			paths([
				section({
					planIds: ["CDraft", "CHidden", "CDeleted", "CLive", "C404", "CDraft"],
				}),
			]),
		).toEqual([
			"sections.0.planIds.2",
			"sections.0.planIds.3",
			"sections.0.planIds.4",
			"sections.0.planIds.5",
		]);
	});

	it("keeps a plan the section already has, but not in another section", () => {
		const stored = [section({ planIds: ["CDeleted", "C404"] })];
		expect(
			paths(
				[
					section({ planIds: ["C404", "CDeleted"] }),
					section({ id: "s-2", planIds: ["CDeleted"] }),
				],
				{ stored },
			),
		).toEqual(["sections.1.planIds.0"]);
	});

	it("lets the list be empty only while the app does not show it", () => {
		expect(paths([])).toEqual([]);
		expect(paths([], { source: "panel" })).toEqual(["sections"]);
	});
});

describe("what a section shows", () => {
	it("offers plans that are not in the bin", () => {
		expect(
			[...PLANS.values()].filter(canBeInSection).map((item) => item.id),
		).toEqual(["C1", "C2", "CDraft", "CHidden"]);
	});

	it("shows only published plans, in the section's order", () => {
		expect(
			shownPlans(
				{ planIds: ["C2", "CDraft", "CHidden", "C404", "CLive", "C1"] },
				PLANS,
			).map((item) => item.id),
		).toEqual(["C2", "C1"]);
	});

	it("says why it leaves a plan out", () => {
		const why = (id: string) => whyNotShown(PLANS.get(id));
		expect(why("C1")).toBeNull();
		expect(why("CDraft")).toBe("szkic");
		expect(why("CHidden")).toBe("ukryty");
		expect(why("CLive")).toBe("wyzwanie z premierą");
		expect(why("C404")).toBe("nie ma już takiego planu");
	});
});

describe("words and paths for the form", () => {
	it("moves the problems of one section onto its own fields", () => {
		const all = [
			{ path: "sections.1.title", message: "a" },
			{ path: "sections.1.planIds.0", message: "b" },
			{ path: "sections.10.title", message: "c" },
		];
		expect(issuesOfSection(all, 1).map((issue) => issue.path)).toEqual([
			"title",
			"planIds.0",
			"sections.10.title",
		]);
	});

	it("names the place of a conflict", () => {
		const list = [section()];
		expect(describeSectionChange("sections[s-1].planIds", list)).toBe(
			"plany sekcji „Dla biegaczy”",
		);
		expect(describeSectionChange("sections[gone].title", list)).toBe(
			"tytuł sekcji",
		);
		expect(describeSectionChange("sections", list)).toBe(
			"lista sekcji i ich kolejność",
		);
	});
});
