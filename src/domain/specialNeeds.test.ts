import { describe, expect, it } from "vitest";
import {
	replaceGroup,
	specialNeedIdsOf,
	splitTrainingTypes,
} from "./specialNeeds";

const NEEDS = new Set(["nojumping", "pregnancysafe"]);
const isNeed = (id: string) => NEEDS.has(id);
const isType = (id: string) => !NEEDS.has(id);

describe("specialNeedIdsOf", () => {
	it("takes the ids from the config's specialNeeds", () => {
		expect([
			...specialNeedIdsOf({
				specialNeeds: [
					{ id: "nojumping" },
					{ id: "pregnancysafe" },
					{ id: "a-third-one" },
				],
			}),
		]).toEqual(["nojumping", "pregnancysafe", "a-third-one"]);
	});

	it("is empty on a backend without them", () => {
		expect(specialNeedIdsOf({}).size).toBe(0);
		expect(specialNeedIdsOf({ specialNeeds: null }).size).toBe(0);
	});
});

describe("splitTrainingTypes", () => {
	it("splits one stored list into the two groups, each in its order", () => {
		expect(
			splitTrainingTypes(
				["cardio", "pregnancysafe", "hiit", "nojumping"],
				NEEDS,
			),
		).toEqual({
			types: ["cardio", "hiit"],
			needs: ["pregnancysafe", "nojumping"],
		});
	});

	it("keeps an id the config does not know among the training types", () => {
		expect(splitTrainingTypes(["old-type", "nojumping"], NEEDS)).toEqual({
			types: ["old-type"],
			needs: ["nojumping"],
		});
	});

	it("puts everything among the training types on a backend without the group", () => {
		expect(splitTrainingTypes(["cardio", "nojumping"], new Set())).toEqual({
			types: ["cardio", "nojumping"],
			needs: [],
		});
	});
});

describe("replaceGroup", () => {
	it("ticking a special need adds it and leaves the training types as they are", () => {
		expect(replaceGroup(["cardio", "hiit"], isNeed, ["pregnancysafe"])).toEqual(
			["cardio", "hiit", "pregnancysafe"],
		);
	});

	it("unticking a special need takes out only that one", () => {
		expect(
			replaceGroup(["cardio", "nojumping", "pregnancysafe"], isNeed, [
				"nojumping",
			]),
		).toEqual(["cardio", "nojumping"]);
	});

	it("changing the training types keeps the special needs where they are", () => {
		expect(
			replaceGroup(["cardio", "nojumping", "hiit"], isType, ["hiit", "yoga"]),
		).toEqual(["nojumping", "hiit", "yoga"]);
	});

	it("gives back the same list when nothing really changed", () => {
		const stored = ["nojumping", "cardio", "pregnancysafe"];
		const { types, needs } = splitTrainingTypes(stored, NEEDS);
		expect(replaceGroup(stored, isType, types)).toEqual(stored);
		expect(replaceGroup(stored, isNeed, needs)).toEqual(stored);
	});

	it("never repeats an id", () => {
		const joined = replaceGroup(["cardio", "nojumping"], isNeed, [
			"nojumping",
			"pregnancysafe",
		]);
		expect(joined).toEqual(["cardio", "nojumping", "pregnancysafe"]);
		expect(new Set(joined).size).toBe(joined.length);
	});

	it("split, then join both groups back: the list as it was", () => {
		const stored = ["pregnancysafe", "strength", "nojumping", "yoga"];
		const { types, needs } = splitTrainingTypes(stored, NEEDS);
		const joined = replaceGroup(
			replaceGroup(stored, isType, types),
			isNeed,
			needs,
		);
		expect(joined).toEqual(stored);
	});
});
