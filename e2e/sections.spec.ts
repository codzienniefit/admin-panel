import type { Page } from "@playwright/test";
import {
	choose,
	confirm,
	dialog,
	expect,
	open,
	pick,
	test,
	toast,
} from "./support/test";

// Tall enough for the "saved" messages in the corner not to cover the list.
test.use({ viewport: { width: 1280, height: 1400 } });

const cards = (page: Page) =>
	page
		.getByRole("list", { name: "Sekcje w kolejności z aplikacji" })
		.getByRole("heading");

async function add(page: Page, title: string, plans: RegExp[]) {
	await page.getByRole("button", { name: "Nowa sekcja" }).first().click();
	const editor = dialog(page, "Nowa sekcja");
	await editor.getByRole("textbox", { name: /^Tytuł/ }).fill(title);
	for (const plan of plans) await choose(editor, "Dodaj: Plany", plan);
	await editor.getByRole("button", { name: "Dodaj sekcję" }).click();
	await confirm(page, "Zapisać zmiany w aplikacji?", "Zapisz");
	await expect(toast(page, "Sekcja dodana").first()).toBeVisible();
	await expect(editor).toBeHidden();
}

test("sections are added, changed, put in another order and removed", async ({
	page,
}) => {
	await open(page, "/challenges");
	await page.getByRole("link", { name: "Sekcje" }).click();
	await expect(
		page.getByText("Zmiany będą widoczne w aplikacji", { exact: false }),
	).toBeVisible();
	await expect(page.getByText("Nie ma jeszcze żadnej sekcji")).toBeVisible();

	await add(page, "[TEST] Dla biegaczy", [/Plan spokojny/]);
	await add(page, "[TEST] Siła", [/· Plan główny$/, /· Plan uzupełniający$/]);
	await expect(cards(page)).toHaveText([/Dla biegaczy/, /Siła/]);
	// The only plan of the first one is hidden.
	await expect(
		page.getByText("Aplikacja pominie tę sekcję", { exact: false }),
	).toBeVisible();

	await expect(page.getByText("Niewidoczny w aplikacji: ukryty")).toBeVisible();

	await page.getByRole("button", { name: "Zmień kolejność…" }).click();
	const order = dialog(page, "Kolejność sekcji");
	await order
		.getByRole("button", { name: "Przesuń wyżej: [TEST] Siła" })
		.click();
	await order.getByRole("button", { name: "Zapisz kolejność" }).click();
	await confirm(page, "Zapisać zmiany w aplikacji?", "Zapisz");
	await expect(toast(page, "Kolejność zapisana")).toBeVisible();
	await expect(cards(page)).toHaveText([/Siła/, /Dla biegaczy/]);

	await page.getByRole("button", { name: "Edytuj sekcję [TEST] Siła" }).click();
	const editor = dialog(page, "[TEST] Siła");
	await editor.getByRole("textbox", { name: "Podtytuł" }).fill("Od podstaw");
	await editor
		.getByRole("button", { name: /^Usuń z listy/ })
		.first()
		.click();
	await editor.getByRole("button", { name: "Zapisz zmiany" }).click();
	await confirm(page, "Zapisać zmiany w aplikacji?", "Zapisz");
	await expect(toast(page, "Sekcja zapisana")).toBeVisible();

	// What was saved is still there after a reload.
	await page.reload();
	await expect(page.getByText("Od podstaw")).toBeVisible();
	await expect(
		page
			.getByRole("list", { name: "Plany w sekcji [TEST] Siła" })
			.locator("li"),
	).toHaveCount(1);

	await page.getByRole("button", { name: "Usuń sekcję [TEST] Siła" }).click();
	await confirm(page, "Usunąć sekcję „[TEST] Siła”?", "Usuń sekcję");
	await expect(cards(page)).toHaveText([/Dla biegaczy/]);
});

test("a section without a title or a plan is not saved, and says why", async ({
	page,
}) => {
	await open(page, "/sections/new");
	const editor = dialog(page, "Nowa sekcja");
	await editor.getByRole("button", { name: "Dodaj sekcję" }).click();
	await expect(editor.getByText("Tytuł jest wymagany")).toBeVisible();
	await expect(
		editor.getByText("Wybierz przynajmniej jeden plan"),
	).toBeVisible();
});

test("a save asks first and can be called off; the last section stays", async ({
	page,
}) => {
	await open(page, "/sections");
	await add(page, "[TEST] Siła", [/· Plan główny$/]);

	await page.getByRole("button", { name: "Edytuj sekcję [TEST] Siła" }).click();
	const editor = dialog(page, "[TEST] Siła");
	await editor.getByRole("textbox", { name: /^Tytuł/ }).fill("[TEST] Moc");
	await editor.getByRole("button", { name: "Zapisz zmiany" }).click();
	await confirm(page, "Zapisać zmiany w aplikacji?", "Anuluj");
	await expect(editor.getByRole("textbox", { name: /^Tytuł/ })).toHaveValue(
		"[TEST] Moc",
	);
	await editor.getByRole("button", { name: "Zapisz zmiany" }).click();
	await confirm(page, "Zapisać zmiany w aplikacji?", "Zapisz");
	await expect(cards(page)).toHaveText([/Moc/]);

	await page.getByRole("button", { name: "Usuń sekcję [TEST] Moc" }).click();
	await confirm(page, /Usunąć sekcję/, "Usuń sekcję");
	await expect(toast(page, "Nie można usunąć")).toBeVisible();
	await expect(cards(page)).toHaveCount(1);
});

test("a clash on the same section keeps the person's change until they choose", async ({
	page,
}) => {
	await open(page, "/sections");
	await add(page, "[TEST] Siła", [/· Plan główny$/]);

	await pick(page, "Konto: Ada Adminowska", "Dane testowe…");
	const controls = dialog(page, "Dane testowe");
	await choose(
		controls,
		"Konflikt przy następnym zapisie",
		"Ktoś zmienia to samo",
	);
	await controls.getByRole("button", { name: "Zamknij" }).last().click();

	await page.getByRole("button", { name: "Edytuj sekcję [TEST] Siła" }).click();
	const editor = dialog(page, "[TEST] Siła");
	await editor.getByRole("textbox", { name: /^Tytuł/ }).fill("[TEST] Moja");
	await editor.getByRole("button", { name: "Zapisz zmiany" }).click();
	await confirm(page, "Zapisać zmiany w aplikacji?", "Zapisz");
	await expect(
		editor.getByText("Ktoś inny zmienił to samo w międzyczasie"),
	).toBeVisible();
	await editor.getByRole("button", { name: "Nadpisz moimi zmianami" }).click();
	await expect(cards(page)).toHaveText([/Moja/]);
});

test("the plans of a section are numbered cards, at most five in view; the order is changed in the editor", async ({
	page,
}) => {
	await open(page, "/sections");
	await page.getByRole("button", { name: "Nowa sekcja" }).first().click();
	const editor = dialog(page, "Nowa sekcja");
	await editor.getByRole("textbox", { name: /^Tytuł/ }).fill("[TEST] Długa");
	for (let n = 0; n < 7; n++) await choose(editor, "Dodaj: Plany", /./);
	await editor.getByRole("button", { name: "Dodaj sekcję" }).click();
	await confirm(page, "Zapisać zmiany w aplikacji?", "Zapisz");
	await expect(editor).toBeHidden();

	const row = page.getByRole("list", { name: "Plany w sekcji [TEST] Długa" });
	const plans = row.getByRole("listitem");
	const ids = () =>
		plans.evaluateAll((cards) =>
			cards.map((card) => card.querySelector("a")?.pathname.split("/").pop()),
		);
	await expect(plans).toHaveCount(7);
	await expect(page.getByText("7 planów", { exact: true })).toBeVisible();
	await expect(plans.nth(4)).toBeInViewport({ ratio: 1 });
	await expect(plans.nth(5)).not.toBeInViewport();
	await expect(plans.nth(6)).toContainText("7");

	const before = await ids();
	await expect(row.getByRole("button")).toHaveCount(0);
	await page
		.getByRole("button", { name: "Edytuj sekcję [TEST] Długa" })
		.click();
	const edited = dialog(page, "[TEST] Długa");
	const down = edited.getByRole("button", { name: /^Przesuń niżej/ });
	await down.nth(0).click();
	await down.nth(1).click();
	await edited.getByRole("button", { name: "Zapisz zmiany" }).click();
	await confirm(page, "Zapisać zmiany w aplikacji?", "Zapisz");
	await expect(edited).toBeHidden();
	// The row stays where it was: it does not follow the moved card.
	await expect(
		page.getByRole("button", { name: /^Wcześniejsze plany/ }),
	).toBeDisabled();
	const [first, second, third, ...rest] = before;
	const after = [second, third, first, ...rest];
	expect(await ids()).toEqual(after);

	await page.getByRole("button", { name: /^Dalsze plany/ }).click();
	await expect(
		page.getByRole("button", { name: /^Dalsze plany/ }),
	).toBeDisabled();
	await expect(plans.nth(6)).toBeInViewport({ ratio: 1 });

	// Saved, and a card opens its plan.
	await page.reload();
	await expect(plans).toHaveCount(7);
	expect(await ids()).toEqual(after);
	await plans.nth(0).getByRole("link").click();
	await expect(page).toHaveURL(new RegExp(`/challenges/${second}$`));
});
