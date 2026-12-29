import type { Page } from "@playwright/test";
import { dialog, expect, open, pick, test, toast } from "./support/test";

// A list that did not load must never look like an empty one, and trying
// again has to bring it back without reloading the page.

test.use({ breaksLoading: true });

/** Makes every list fail to load, or work again ("Dane testowe"). */
async function switchFailure(page: Page) {
	await pick(page, "Konto: Ada Adminowska", "Dane testowe…");
	const controls = dialog(page, "Dane testowe");
	await controls
		.getByRole("switch", { name: "Listy się nie wczytują" })
		.click();
	await controls.getByRole("button", { name: "Zamknij" }).last().click();
	await expect(controls).toBeHidden();
}

/** Opens a tab whose list was not loaded yet, with loading broken. */
async function openBroken(page: Page, tab: string) {
	// Loads no list but the planner's settings.
	await open(page, "/settings/app");
	await switchFailure(page);
	await page.getByRole("link", { name: tab, exact: true }).first().click();
}

const TABS = [
	{
		tab: "Wyzwania",
		failed: "wyzwań",
		empty: "Brak wyzwań",
		item: "Wiosenny start",
	},
	{
		tab: "Treningi",
		failed: "treningów",
		empty: "Brak treningów",
		item: "treningów",
	},
	{ tab: "Media", failed: "plików", empty: "Brak plików", item: /\d+ plik/ },
	{
		tab: "Wiadomości",
		failed: "wiadomości",
		empty: "Brak wiadomości",
		item: /\d+ wiadomo/,
	},
	{ tab: "Odznaki", failed: "odznak", empty: "Brak odznak", item: /\d+ odzna/ },
	{
		tab: "Sekcje",
		failed: "sekcji",
		empty: "Nie ma jeszcze żadnej sekcji",
		item: "Nie ma jeszcze żadnej sekcji",
	},
	{ tab: "Oferty", failed: "ofert", empty: "Brak ofert", item: /\d+ ofert/ },
];

for (const { tab, failed, empty, item } of TABS) {
	test(`${tab}: a list that did not load says so, and trying again brings it`, async ({
		page,
	}) => {
		await openBroken(page, tab);
		const notice = page
			.getByRole("alert")
			.filter({ hasText: `Nie udało się wczytać ${failed}` });
		await expect(notice).toBeVisible();
		await expect(page.getByText(empty)).toHaveCount(0);

		// Still broken: the notice stays.
		const again = notice.getByRole("button", { name: "Spróbuj ponownie" });
		await again.click();
		await expect(again).toBeEnabled();
		await expect(notice).toBeVisible();

		await switchFailure(page);
		await again.click();
		await expect(notice).toHaveCount(0);
		await expect(page.locator("main").getByText(item).first()).toBeVisible();
	});
}

test("„Odśwież” also brings back a list that did not load", async ({
	page,
}) => {
	await openBroken(page, "Oferty");
	await expect(page.getByText("Nie udało się wczytać ofert")).toBeVisible();
	await switchFailure(page);
	await page.getByRole("button", { name: "Odśwież" }).click();
	await expect(page.getByText("Nie udało się wczytać ofert")).toHaveCount(0);
	await expect(page.getByText(/\d+ ofert/)).toBeVisible();
});

test("a refresh that fails keeps the list on screen and says so", async ({
	page,
}) => {
	await open(page, "/offers");
	await expect(page.getByText(/\d+ ofert/)).toBeVisible();
	await switchFailure(page);
	await page.getByRole("button", { name: "Odśwież" }).click();
	await expect(toast(page, "Nie udało się odświeżyć listy")).toBeVisible();
	await expect(page.getByText(/\d+ ofert/)).toBeVisible();
});

test("a new item cannot be started on a list that did not load", async ({
	page,
}) => {
	await openBroken(page, "Oferty");
	await page.getByRole("button", { name: "Nowa oferta" }).first().click();
	const editor = page.getByRole("dialog");
	await expect(editor.getByText("Nie udało się wczytać ofert")).toBeVisible();
	await expect(editor.getByRole("textbox")).toHaveCount(0);
});

test("the calendar and the settings say so too", async ({ page }) => {
	await openBroken(page, "Wyzwania");
	await page.getByRole("link", { name: "Kalendarz", exact: true }).click();
	const notice = page.getByRole("alert").filter({ hasText: "Nie udało się" });
	await expect(notice.first()).toBeVisible();

	await page
		.getByRole("link", { name: "Ustawienia", exact: true })
		.first()
		.click();
	await page.getByRole("link", { name: "Foldery", exact: true }).click();
	await expect(notice).toContainText("Nie udało się wczytać ustawień");
	await switchFailure(page);
	await notice.getByRole("button", { name: "Spróbuj ponownie" }).click();
	await expect(notice).toHaveCount(0);
});
