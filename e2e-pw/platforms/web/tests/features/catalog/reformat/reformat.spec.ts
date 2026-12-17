import { expect } from "@playwright/test";
import { catalogTest } from "@web/fixtures/catalog.fixture";
import type CatalogPage from "@web/pom/catalog.page";

/**
 * The catalog holds one article written outside the standard, one already in it, one the parser
 * cannot read, and a nested category — so that a single run has something to rewrite, something to
 * leave alone, and something to report as unread.
 */
catalogTest.use({
	startUrl: "/reformat-test-catalog",
	dir: new URL(".", import.meta.url),
	isolated: true,
});

const openConfirm = async (catalogPage: CatalogPage) => {
	await catalogPage.openCatalogSettings("Advanced");
	await catalogPage.modal.getByRole("button", { name: "Reformat", exact: true }).click();
};

catalogTest.describe("Reformatting a catalog from its settings", () => {
	catalogTest(
		"the button explains itself and opens a confirmation, and cancelling changes nothing",
		async ({ catalogPage, sharedPage }) => {
			await catalogPage.waitForLoad();
			const dialog = sharedPage.getByRole("alertdialog");

			await catalogTest.step("the button explains itself and opens a confirmation", async () => {
				await catalogPage.openCatalogSettings("Advanced");

				await expect(catalogPage.modal.getByRole("button", { name: "Reformat", exact: true })).toBeVisible();
				await expect.soft(catalogPage.modal.getByText(/bring the catalog's files to the form/)).toBeVisible();
				// Without a repository there are no colleagues to warn: `publish-reformat` sees these texts shown.
				await expect
					.soft(catalogPage.modal.getByText(/once your colleagues have published theirs/))
					.toBeHidden();

				await catalogPage.modal.getByRole("button", { name: "Reformat", exact: true }).click();

				await expect(dialog.getByText("Reformat the catalog?")).toBeVisible();
				await expect.soft(dialog.getByText(/The text of the articles does not change/)).toBeVisible();
				await expect.soft(dialog.getByText(/they may get conflicts when they sync/)).toBeHidden();
				await expect.soft(dialog.getByRole("button", { name: "Reformat", exact: true })).toBeVisible();
				await expect(dialog.getByRole("button", { name: "Cancel" })).toBeVisible();
			});

			await catalogTest.step("cancelling changes nothing", async () => {
				await dialog.getByRole("button", { name: "Cancel" }).click();
				await expect(dialog).toBeHidden();

				await catalogPage.goto("/reformat-test-catalog/loose");
				await catalogPage.waitForLoad();
				expect((await catalogPage.currentArticleContent()).md).toContain("-  Первый пункт");
			});
		},
	);

	catalogTest(
		"the report names what was rewritten and what could not be read, and leads to the article written in the standard layout",
		async ({ catalogPage, sharedPage }) => {
			await catalogPage.waitForLoad();
			await openConfirm(catalogPage);

			const dialog = sharedPage.getByRole("alertdialog");
			await dialog.getByRole("button", { name: "Reformat", exact: true }).click();
			const report = sharedPage.getByRole("alertdialog");
			await expect(report.getByText("The catalog is reformatted")).toBeVisible({ timeout: 60_000 });

			await catalogTest.step("the report names what was rewritten and what could not be read", async () => {
				// Three of the four readable articles were outside the standard; the fourth already had it.
				await expect.soft(report.getByText("Changed articles (3)")).toBeVisible();
				await expect.soft(report.getByText("Не по стандарту")).toBeVisible();
				await expect.soft(report.getByText("Статья раздела")).toBeVisible();
				await expect.soft(report.getByText("Уже по стандарту")).toBeHidden();

				await expect.soft(report.getByText("Could not be read (1)")).toBeVisible();
				await expect.soft(report.getByText("Нечитаемая")).toBeVisible();

				// Where an article lies: the categories above it, then its file.
				await expect
					.soft(report.getByRole("listitem").filter({ hasText: "Статья раздела" }))
					.toContainText("Раздел / inner.md");
			});

			await catalogTest.step("the article that was rewritten is written in the standard layout", async () => {
				// The title in the report is the way to the article: it closes the report and opens the page.
				await report.getByRole("link", { name: "Не по стандарту" }).click();
				await expect(report).toBeHidden();
				await expect(sharedPage).toHaveURL(/\/loose(\?|$)/);
				await catalogPage.waitForLoad();

				const { md } = await catalogPage.currentArticleContent();
				expect(md).toContain("- Первый пункт");
				expect(md).not.toContain("-  Первый пункт");
			});
		},
	);
});
