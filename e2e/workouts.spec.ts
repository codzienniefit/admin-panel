import { confirm, dialog, expect, open, test, toast } from "./support/test";

test("search ignores Polish letters and stays in the address", async ({
	page,
}) => {
	await open(page, "/workouts");
	const search = page.getByRole("searchbox", { name: "Szukaj treningu" });
	await search.fill("mobilnosc bioder");

	const found = page.getByRole("row", { name: /Poranna mobilność bioder/ });
	await expect(found).toBeVisible();
	await expect(page.getByRole("row", { name: /Interwały HIIT/ })).toHaveCount(
		0,
	);
	await expect(page).toHaveURL(/q=mobilnosc/);

	// A filtered list can be sent to a colleague: it survives a reload.
	await page.reload();
	await expect(search).toHaveValue("mobilnosc bioder");
	await expect(found).toBeVisible();
});

test("a new workout needs a name, then is saved as a draft", async ({
	page,
}) => {
	await open(page, "/workouts");
	await page.getByRole("button", { name: "Nowy trening" }).click();
	const editor = dialog(page, "Nowy trening");

	await editor.getByRole("button", { name: "Utwórz trening" }).click();
	await expect(editor.getByRole("textbox", { name: "Nazwa" })).toHaveAttribute(
		"aria-invalid",
		"true",
	);

	await editor
		.getByRole("textbox", { name: "Nazwa" })
		.fill("[TEST] Nowy trening z testu");
	await editor.getByRole("button", { name: "Utwórz trening" }).click();
	await expect(toast(page, "Trening utworzony")).toBeVisible();

	await open(page, "/workouts?q=%5BTEST%5D&status=draft");
	await expect(
		page.getByRole("row", { name: /\[TEST\] Nowy trening z testu/ }),
	).toBeVisible();
});

test("an edited workout is saved and is still there after a reload", async ({
	page,
}) => {
	await open(page, "/workouts/W1");
	const editor = dialog(page, "Poranna mobilność bioder");
	await editor
		.getByRole("textbox", { name: "Komentarz" })
		.fill("sprawdzone w teście");
	await editor.getByRole("button", { name: "Zapisz zmiany" }).click();
	await expect(toast(page, "Trening zapisany")).toBeVisible();

	await open(page, "/workouts/W1");
	await expect(
		dialog(page, "Poranna mobilność bioder").getByRole("textbox", {
			name: "Komentarz",
		}),
	).toHaveValue("sprawdzone w teście");
});

test("closing an editor with unsaved input asks first", async ({ page }) => {
	await open(page, "/workouts/W1");
	const editor = dialog(page, "Poranna mobilność bioder");
	await editor.getByRole("textbox", { name: "Nazwa" }).fill("Zmieniona nazwa");
	await editor.getByRole("button", { name: "Anuluj" }).click();

	// Staying keeps what was typed.
	const question = dialog(page, "Zamknąć bez zapisywania?");
	await question.getByRole("button", { name: "Anuluj" }).click();
	await expect(editor.getByRole("textbox", { name: "Nazwa" })).toHaveValue(
		"Zmieniona nazwa",
	);

	// Leaving throws it away.
	await editor.getByRole("button", { name: "Anuluj" }).click();
	await confirm(page, "Zamknąć bez zapisywania?", "Zamknij bez zapisu");
	await expect(editor).toBeHidden();
	await expect(page).toHaveURL(/\/workouts$/);

	// Nothing was saved.
	await open(page, "/workouts/W1");
	await expect(dialog(page, "Poranna mobilność bioder")).toBeVisible();
});

test("opening and closing a workout leaves the list where it was", async ({
	page,
}) => {
	await open(page, "/workouts");
	await expect(page.getByRole("row").nth(30)).toBeVisible();
	await page.evaluate(() => window.scrollTo(0, 900));
	await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(900);

	// a row in view, not one the scroll would have to bring back
	const row = page
		.getByRole("row")
		.filter({ hasNot: page.getByRole("columnheader") })
		.nth(12);
	await row.click();
	await expect(page).toHaveURL(/\/workouts\/W/);
	await expect(page.getByRole("dialog")).toBeVisible();
	expect(await page.evaluate(() => window.scrollY)).toBe(900);

	await page
		.getByRole("dialog")
		.getByRole("button", { name: "Zamknij", exact: true })
		.click();
	await expect(page.getByRole("dialog")).toHaveCount(0);
	await expect(page).toHaveURL(/\/workouts$/);
	expect(await page.evaluate(() => window.scrollY)).toBe(900);

	// another screen still starts at the top
	await page.getByRole("link", { name: "Wyzwania" }).click();
	await expect(page).toHaveURL(/\/challenges/);
	await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
});

test("the status is picked in the form and saved with the rest, after a question that says so", async ({
	page,
}) => {
	// W1 is published and in a challenge's plan.
	await open(page, "/workouts/W1");
	const editor = dialog(page, "Poranna mobilność bioder");
	await editor
		.getByRole("textbox", { name: "Komentarz" })
		.fill("ukryty w teście");

	// in a plan: not to the bin; published once: never a draft again
	await editor.getByRole("combobox", { name: "Status", exact: true }).click();
	await expect(page.getByRole("option", { name: /^W koszu/ })).toHaveAttribute(
		"aria-disabled",
		"true",
	);
	await expect(page.getByRole("option", { name: /^Szkic/ })).toHaveAttribute(
		"aria-disabled",
		"true",
	);
	await page.getByRole("option", { name: /^Ukryte/ }).click();
	await expect(
		editor.getByText(/Zmieni się po kliknięciu „Zapisz zmiany”/),
	).toBeVisible();

	await editor.getByRole("button", { name: "Zapisz zmiany" }).click();
	const question = dialog(page, "Ukryć trening?");
	await expect(
		question.getByText(/Zapiszą się też pozostałe zmiany z formularza/),
	).toBeVisible();
	await confirm(page, "Ukryć trening?", "Zapisz i ukryj");
	await expect(toast(page, "Trening ukryty")).toBeVisible();

	await open(page, "/workouts/W1");
	const reopened = dialog(page, "Poranna mobilność bioder");
	await expect(
		reopened.getByRole("combobox", { name: "Status", exact: true }),
	).toHaveText(/Ukryte/);
	await expect(
		reopened.getByRole("textbox", { name: "Komentarz" }),
	).toHaveValue("ukryty w teście");
});

test("a change only to the comment is saved, and the toast and the list show it", async ({
	page,
}) => {
	await open(page, "/workouts/W126");
	const editor = dialog(page, "Joga całego ciała na macie");
	await editor
		.getByRole("textbox", { name: "Komentarz" })
		.fill("tylko komentarz");
	await editor.getByRole("button", { name: "Zapisz zmiany" }).click();

	const saved = toast(page, "Trening zapisany");
	await expect(saved).toContainText("Zmienione: Komentarz.");
	await expect(saved).toContainText(/Zapisano na serwerze \d{2}\.\d{2}\.\d{4}/);

	// the list has the time of the save, not only its day
	const row = page.getByRole("row", { name: /tylko komentarz/ });
	await expect(row).toContainText(/\d{2}:\d{2}/);
});

test("saving with nothing changed says so and keeps the editor open", async ({
	page,
}) => {
	await open(page, "/workouts/W126");
	const editor = dialog(page, "Joga całego ciała na macie");
	// only spaces around a text: not a change
	await editor.getByRole("textbox", { name: "Nazwa" }).press("End");
	await editor.getByRole("textbox", { name: "Nazwa" }).pressSequentially("  ");
	await editor.getByRole("button", { name: "Zapisz zmiany" }).click();

	await expect(toast(page, "Nie było nic do zapisania")).toBeVisible();
	await expect(editor).toBeVisible();
});

test("a special need is ticked in its own group, saved in the training types and there after reopening", async ({
	page,
}) => {
	await open(page, "/workouts/W126");
	let editor = dialog(page, "Joga całego ciała na macie");
	const needs = editor.getByRole("combobox", {
		name: "Dopasowane do potrzeb",
		exact: true,
	});
	await expect(
		editor.getByText(
			"Służy tylko do filtrowania. Nie jest widoczne na karcie treningu.",
		),
	).toBeVisible();
	// the special needs are not offered among the training types
	await editor.getByRole("combobox", { name: "Typ", exact: true }).click();
	await expect(page.getByRole("option", { name: "Joga" })).toBeVisible();
	await expect(
		page.getByRole("option", { name: "Bezpieczne w ciąży" }),
	).toHaveCount(0);
	await page.keyboard.press("Escape");

	await needs.click();
	await page.getByRole("option", { name: "Bezpieczne w ciąży" }).click();
	await page.getByRole("option", { name: "Bez skakania" }).click();
	await page.keyboard.press("Escape");
	await editor.getByRole("button", { name: "Zapisz zmiany" }).click();
	await expect(toast(page, "Trening zapisany")).toContainText("Zmienione: Typ");

	await open(page, "/workouts/W126");
	editor = dialog(page, "Joga całego ciała na macie");
	await expect(needs).toContainText("Bezpieczne w ciąży");
	await expect(needs).toContainText("Bez skakania");
	await expect(
		editor.getByRole("combobox", { name: "Typ", exact: true }),
	).not.toContainText("Bezpieczne w ciąży");

	// unticked again, and saved
	await needs.click();
	await page.getByRole("option", { name: "Bezpieczne w ciąży" }).click();
	await page.keyboard.press("Escape");
	await editor.getByRole("button", { name: "Zapisz zmiany" }).click();
	await expect(toast(page, "Trening zapisany")).toBeVisible();
	await open(page, "/workouts/W126");
	await expect(needs).not.toContainText("Bezpieczne w ciąży");
	await expect(needs).toContainText("Bez skakania");
});

test('only "Bezpieczne w ciąży" is not a training type: the server\'s error shows at "Typ"', async ({
	page,
}) => {
	await open(page, "/workouts/W126");
	const editor = dialog(page, "Joga całego ciała na macie");
	const types = editor.getByRole("combobox", { name: "Typ", exact: true });
	// untick both training types it has
	await types.click();
	await page.getByRole("option", { name: "Joga" }).click();
	await page.getByRole("option", { name: "Rozciąganie" }).click();
	await page.keyboard.press("Escape");
	await editor
		.getByRole("combobox", { name: "Dopasowane do potrzeb", exact: true })
		.click();
	await page.getByRole("option", { name: "Bezpieczne w ciąży" }).click();
	await page.keyboard.press("Escape");
	await editor.getByRole("button", { name: "Zapisz zmiany" }).click();

	await expect(
		editor.getByText("Wybierz przynajmniej jeden typ treningu"),
	).toBeVisible();
	await expect(editor).toBeVisible();
});
