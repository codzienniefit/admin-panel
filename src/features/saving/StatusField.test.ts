import { describe, expect, it } from "vitest";
import { statusDone, statusOptions, statusQuestion } from "./StatusField";

// The status choice of a workout or a challenge: which statuses can be
// picked, as the backend allows the move, and what is asked before a save.

const pickable = (options: ReturnType<typeof statusOptions>) =>
	options.filter((option) => !option.disabled).map((option) => option.value);

describe("statusOptions", () => {
	it("offers only a draft or publishing for something new", () => {
		const options = statusOptions(undefined, "workout");
		expect(options.map((option) => option.value)).toEqual([
			"draft",
			"published",
		]);
		expect(pickable(options)).toEqual(["draft", "published"]);
	});

	it("lets a draft go anywhere", () => {
		expect(pickable(statusOptions({ status: "draft" }, "workout"))).toEqual([
			"draft",
			"published",
			"hidden",
			"deleted",
		]);
	});

	it("never takes something the app has shown back to a draft, and says why", () => {
		const options = statusOptions({ status: "published" }, "challenge");
		expect(pickable(options)).toEqual(["published", "hidden", "deleted"]);
		expect(options[0]).toMatchObject({
			value: "draft",
			disabled: true,
			hint: "było już w aplikacji",
		});
		// hidden now, published once
		expect(
			pickable(statusOptions({ status: "hidden", wasPublic: true }, "workout")),
		).toEqual(["published", "hidden", "deleted"]);
	});

	it("restores from the bin only to what the backend restores to", () => {
		const shown = statusOptions(
			{ status: "deleted", wasPublic: true },
			"workout",
		);
		expect(pickable(shown)).toEqual(["hidden", "deleted"]);
		expect(shown.find((option) => option.value === "published")?.hint).toBe(
			"najpierw przywróć jako „Ukryte”",
		);

		const never = statusOptions({ status: "deleted" }, "challenge");
		expect(pickable(never)).toEqual(["draft", "deleted"]);
	});

	it("blocks what the caller refuses, but never the status it already has", () => {
		const options = statusOptions({ status: "published" }, "workout", {
			deleted: "używany w wyzwaniach",
		});
		expect(options.find((option) => option.value === "deleted")).toMatchObject({
			disabled: true,
			hint: "używany w wyzwaniach",
		});
		const binned = statusOptions(
			{ status: "deleted", wasPublic: true },
			"workout",
			{ deleted: "używany w wyzwaniach" },
		);
		expect(binned.find((option) => option.value === "deleted")?.disabled).toBe(
			false,
		);
	});
});

describe("statusQuestion", () => {
	it("asks before publishing, hiding something public, or deleting", () => {
		expect(
			statusQuestion("workout", "draft", "published", false),
		).toMatchObject({
			title: "Opublikować trening?",
			confirmLabel: "Opublikuj",
		});
		expect(
			statusQuestion("challenge", "published", "hidden", false),
		).toMatchObject({ title: "Ukryć wyzwanie?", confirmLabel: "Ukryj" });
		expect(statusQuestion("workout", "hidden", "deleted", false)).toMatchObject(
			{ title: "Usunąć trening?", destructive: true },
		);
	});

	it("says when the rest of the form is saved too", () => {
		const question = statusQuestion("challenge", "draft", "published", true);
		expect(question?.description).toContain(
			"Zapiszą się też pozostałe zmiany z formularza.",
		);
		expect(question?.confirmLabel).toBe("Zapisz i opublikuj");
		expect(
			statusQuestion("challenge", "draft", "published", false)?.description,
		).not.toContain("pozostałe zmiany");
	});

	it("asks nothing when the status stays, or for a move nobody in the app sees", () => {
		expect(statusQuestion("workout", "published", "published", true)).toBe(
			null,
		);
		// a draft was never visible, so hiding it takes nothing away
		expect(statusQuestion("workout", "draft", "hidden", false)).toBe(null);
		// restoring from the bin
		expect(statusQuestion("challenge", "deleted", "hidden", false)).toBe(null);
		expect(statusQuestion("challenge", "deleted", "draft", false)).toBe(null);
	});

	it("asks before a new workout goes straight out", () => {
		expect(
			statusQuestion("workout", undefined, "published", false)?.title,
		).toBe("Opublikować trening?");
		expect(statusQuestion("workout", undefined, "draft", false)).toBe(null);
	});
});

describe("statusDone", () => {
	it("names the move in the toast", () => {
		expect(statusDone("workout", "hidden")).toBe("Trening ukryty");
		expect(statusDone("challenge", "deleted")).toBe("Wyzwanie w koszu");
		expect(statusDone("challenge", "draft")).toBeUndefined();
	});
});
