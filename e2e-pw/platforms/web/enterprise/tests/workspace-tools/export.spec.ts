import { expect, type Page } from "@playwright/test";
import { PRINT_PREVIEW } from "@utils/budgets";
import { toolsTest as test, workspaceFragment } from "../../fixtures/workspaceTools.fixture";
import { TOOLS } from "../../utils/toolsData";

const printPreview = (page: Page) => page.getByRole("region", { name: "Print preview" });

// The preview outlives the test unless dismissed; `NO_PRINT` (base.fixture) stops the export right
// before `window.print()`, leaving the paginated pages in the document.
test.afterEach(async ({ sharedPage }) => {
	const preview = printPreview(sharedPage);
	const close = preview.getByRole("button", { name: "Close", exact: true });
	if (await close.count()) await close.click();
	await expect(preview).toHaveCount(0);
});

// The export lays out its own copy of the article; under four workers that alone can take a minute.
test.setTimeout(120_000);

test.describe("PDF export", () => {
	test("prints the content of a workspace fragment", async ({ sharedPage, openArticle }) => {
		await openArticle("host", { host: `Before the fragment\n\n${workspaceFragment(TOOLS.shared.id)}` });
		await expect(sharedPage.getByText(TOOLS.shared.text)).toBeVisible();

		await sharedPage.getByRole("button", { name: "Share", exact: true }).click();
		const popover = sharedPage.getByRole("dialog");
		await popover.getByRole("radio", { name: "Export", exact: true }).click();
		await popover.getByRole("tab", { name: "Article", exact: true }).click();
		await popover.getByRole("radio", { name: "PDF", exact: true }).click();
		await popover.getByRole("button", { name: "Download PDF" }).click();

		const preview = printPreview(sharedPage);
		await expect(preview).toBeVisible({ timeout: PRINT_PREVIEW });
		await expect(preview.getByText("Before the fragment")).toBeVisible();
		await expect(preview.getByText(TOOLS.shared.text)).toBeVisible();
	});
});
