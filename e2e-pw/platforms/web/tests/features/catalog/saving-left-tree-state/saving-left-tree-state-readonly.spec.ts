import { expect, type Locator, type Page } from "@playwright/test";
import { catalogNav } from "@utils/catalogTree";
import { catalogTest } from "@web/fixtures/catalog.fixture";

catalogTest.use({
	startUrl: "/test-catalog",
	dir: new URL(".", import.meta.url),
	isolated: true,
	isReadOnly: true,
});

// A read-only row has no stable role: a top-level folder is a plain row, a nested one a link, a selected nested one neither.
const navRow = (page: Page, title: string): Locator =>
	catalogNav(page).getByRole("listitem").getByLabel(title, { exact: true });

const navRowChevron = (row: Locator): Locator => row.getByRole("button", { name: /^(Expand|Collapse)$/ });

catalogTest.describe("Saving Left Nav Tree State (read-only mode)", () => {
	catalogTest.describe.configure({ mode: "serial" });

	catalogTest("collapsed state persists after expand-then-collapse", async ({ catalogPage, sharedPage }) => {
		const leafArticle = navRow(sharedPage, "Leaf Article");
		const childCategoryItem = navRow(sharedPage, "Child Category");
		const childCategoryChevron = navRowChevron(childCategoryItem);

		// Expand first
		await childCategoryChevron.click();
		await expect(leafArticle).toBeVisible();
		await expect.poll(() => catalogPage.getNavTreeState("test-catalog")).not.toHaveLength(0);

		// Then collapse
		await childCategoryChevron.click();
		await expect(leafArticle).not.toBeVisible();

		// Wait for OPFS state to be saved (child-category path removed)
		await expect
			.poll(() => catalogPage.getNavTreeState("test-catalog"))
			.not.toContain("test-catalog/parent-category/child-category/_index.md");

		// Reload — collapsed state should be restored from OPFS
		await sharedPage.reload();
		await expect(leafArticle).not.toBeVisible();
	});

	catalogTest("expanding one sibling does not affect another", async ({ catalogPage, sharedPage }) => {
		const leafArticle = navRow(sharedPage, "Leaf Article");
		const siblingLeaf = navRow(sharedPage, "Sibling Leaf");

		const childCategoryItem = navRow(sharedPage, "Child Category");
		const siblingCategoryItem = navRow(sharedPage, "Sibling Category");

		const childCategoryChevron = navRowChevron(childCategoryItem);
		const siblingCategoryChevron = navRowChevron(siblingCategoryItem);

		await expect(childCategoryItem).toBeVisible();
		await expect(leafArticle).not.toBeVisible();

		// Expand only child category
		await childCategoryChevron.click();
		await expect(leafArticle).toBeVisible();
		await expect(siblingLeaf).not.toBeVisible();

		await expect.poll(() => catalogPage.getNavTreeState("test-catalog")).not.toHaveLength(0);

		// Reload — only child should be expanded, sibling stays collapsed
		await sharedPage.reload();
		await expect(leafArticle).toBeVisible();
		await expect(siblingLeaf).not.toBeVisible();

		// Now expand sibling too
		await siblingCategoryChevron.click();
		await expect(siblingLeaf).toBeVisible();

		await expect
			.poll(() => catalogPage.getNavTreeState("test-catalog"))
			.toContain("test-catalog/parent-category/sibling-category/_index.md");

		// Reload — both should be expanded
		await sharedPage.reload();
		await expect(leafArticle).toBeVisible();
		await expect(siblingLeaf).toBeVisible();
	});

	catalogTest("state persists when navigating to a different article", async ({ catalogPage, sharedPage }) => {
		const leafArticle = navRow(sharedPage, "Leaf Article");
		const childCategoryItem = navRow(sharedPage, "Child Category");
		const childCategoryChevron = navRowChevron(childCategoryItem);

		// Expand child category
		await expect(childCategoryChevron).toBeVisible();
		await childCategoryChevron.click();
		await expect(leafArticle).toBeVisible();

		await expect.poll(() => catalogPage.getNavTreeState("test-catalog")).not.toHaveLength(0);

		// Navigate to an article outside the expanded branch: the branch of the open article opens anyway
		await navRow(sharedPage, "Sibling Category").getByText("Sibling Category", { exact: true }).click();
		await sharedPage.waitForURL(/sibling-category$/);

		// The child category should still be expanded after navigation
		await expect(leafArticle).toBeVisible();
		await sharedPage.reload();
		await expect(leafArticle).toBeVisible();
	});
});
