import { describe, expect, it } from "vitest";
import { multiSelection } from "./MultiSelect";

const options = [
	{ value: "a", label: "Alfa" },
	{ value: "b", label: "Beta" },
	{ value: "c", label: "Gamma" },
];

// What is picked is what is stored: the control never drops, renames or
// reorders a stored value on its own, so ticking one more keeps the rest.
describe("multiSelection", () => {
	it("keeps the stored order, not the order of the options", () => {
		const { selected } = multiSelection(options, ["c", "a"]);

		expect(selected.map((option) => option.value)).toEqual(["c", "a"]);
		expect(selected.map((option) => option.label)).toEqual(["Gamma", "Alfa"]);
	});

	it("keeps a stored value the options do not have, shown by its id in grey and listed so it can be unticked", () => {
		const { selected, items } = multiSelection(options, ["b", "retired"]);

		expect(selected).toEqual([
			{ value: "b", label: "Beta" },
			{ value: "retired", label: "retired", tone: "grey" },
		]);
		expect(items.map((option) => option.value)).toEqual([
			"a",
			"b",
			"c",
			"retired",
		]);
	});

	it("lists only the options when everything stored is known, and nothing picked for an empty value", () => {
		expect(multiSelection(options, ["a"]).items).toEqual(options);
		expect(multiSelection(options, []).selected).toEqual([]);
	});
});
