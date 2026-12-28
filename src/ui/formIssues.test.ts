import type { UseFormReturn } from "react-hook-form";
import { describe, expect, it } from "vitest";
import { placeIssues } from "./formIssues";

type Values = { title: string; trainingTypeIds: string[] };

function fakeForm() {
	const errors: Array<[string, string]> = [];
	const form = {
		setError: (path: string, error: { message: string }) => {
			errors.push([path, error.message]);
		},
	} as unknown as UseFormReturn<Values>;
	return { form, errors };
}

describe("placeIssues", () => {
	it("puts a problem at the field its path names", () => {
		const { form, errors } = fakeForm();
		const elsewhere = placeIssues(
			form,
			["title", "trainingTypeIds"],
			[
				{
					path: "trainingTypeIds",
					message: "Wybierz przynajmniej jeden typ treningu",
				},
			],
		);
		expect(errors).toEqual([
			["trainingTypeIds", "Wybierz przynajmniej jeden typ treningu"],
		]);
		expect(elsewhere).toEqual([]);
	});

	it("puts a problem with one entry of a list (trainingTypeIds.2: DUPLICATE) at the list's field", () => {
		const { form, errors } = fakeForm();
		const elsewhere = placeIssues(
			form,
			["title", "trainingTypeIds"],
			[{ path: "trainingTypeIds.2", message: "Powtórzony typ treningu" }],
		);
		expect(errors).toEqual([["trainingTypeIds", "Powtórzony typ treningu"]]);
		expect(elsewhere).toEqual([]);
	});

	it("gives back what no field of the form is about", () => {
		const { form, errors } = fakeForm();
		const issues = [
			{ path: "specialNeedIds", message: "Nieznane pole" },
			{ path: "equipmentIds.0", message: "Nieznany sprzęt" },
		];
		expect(placeIssues(form, ["title", "trainingTypeIds"], issues)).toEqual(
			issues,
		);
		expect(errors).toEqual([]);
	});
});
