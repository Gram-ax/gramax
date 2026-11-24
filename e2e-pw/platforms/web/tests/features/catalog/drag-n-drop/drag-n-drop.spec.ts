import { expect, type Page } from "@playwright/test";
import { dragInto, navItem, navItemChevron, reveal } from "@utils/catalogTree";
import { catalogTest } from "@web/fixtures/catalog.fixture";

catalogTest.use({
	startUrl: "/test-catalog",
	dir: new URL(".", import.meta.url),
	isolated: true,
});

const expandItem = async (page: Page, title: string, childTitle: string) => {
	const chevron = navItemChevron(page, title);
	await expect(chevron).toBeVisible();
	await chevron.click();
	await expect(chevron).toHaveAccessibleName("Collapse");
	await navItem(page, childTitle).click({ trial: true });
};

const orderOf = async (
	page: Page,
	catalogPage: { currentArticleProps: () => Promise<{ order?: number; title?: string }> },
	title: string,
) => {
	await expect(async () => {
		await navItem(page, title).getByText(title, { exact: true }).click();
		await expect.poll(async () => (await catalogPage.currentArticleProps()).title, { timeout: 2000 }).toBe(title);
	}).toPass({ timeout: 15_000 });
	return (await catalogPage.currentArticleProps()).order;
};

catalogTest.describe("Drag and drop in the navigation tree", () => {
	catalogTest("reorders a section before its sibling", async ({ catalogPage, sharedPage }) => {
		const page = sharedPage;
		await expandItem(page, "Раздел 2 уровня", "Второй раздел 3 уровня");

		// dropping "Второй раздел" (order 2) onto its parent makes it the first
		// child — i.e. before "Первый раздел" (order 1) → order 0.5
		await expect(navItem(page, "Второй раздел 3 уровня")).toBeVisible();
		await dragInto(page, navItem(page, "Второй раздел 3 уровня"), navItem(page, "Раздел 2 уровня"));

		expect(await orderOf(page, catalogPage, "Второй раздел 3 уровня")).toBe(0.5);
	});

	catalogTest("nests an article into a sibling section", async ({ catalogPage, sharedPage }) => {
		const page = sharedPage;
		await expandItem(page, "Раздел 2 уровня", "Второй раздел 3 уровня");
		await reveal(page, "Первый раздел 3 уровня", "Статья 2 уровня");

		await dragInto(page, navItem(page, "Статья 2 уровня"), navItem(page, "Второй раздел 3 уровня"));

		// the article now lives inside "Второй раздел"; reveal it (drop may auto-expand)
		await reveal(page, "Второй раздел 3 уровня", "Статья 2 уровня");

		// it became the first child of "Второй раздел" (before its existing child) → order 0.5
		expect(await orderOf(page, catalogPage, "Статья 2 уровня")).toBe(0.5);
	});

	catalogTest("reorders a root section before its sibling", async ({ catalogPage, sharedPage }) => {
		const page = sharedPage;

		// "git" (root, order 2) dropped onto "catalog" (root, order 1) lands before it
		await expect(navItem(page, "git")).toBeVisible();
		await dragInto(page, navItem(page, "git"), navItem(page, "catalog"));

		expect(await orderOf(page, catalogPage, "git")).toBe(0.5);
	});
});
