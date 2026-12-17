import { waitForHydration } from "@docportal/utils";
import { expect, type Page, test } from "@playwright/test";
import { PRINT_CATALOG } from "@utils/budgets";
import { env } from "@utils/utils";

const catalog = env("GX_E2E_GIT_TEST_REPO");
const ARTICLE = `${catalog}/terms`;
const SECTION = `${catalog}/content/block-nodes`;

const openPage = async (page: Page, path: string) => {
	await page.goto(`/${path}`, { waitUntil: "domcontentloaded" });
	await waitForHydration(page);
};

const shareButton = (page: Page) => page.getByRole("button", { name: "Share", exact: true });

const openExport = async (page: Page) => {
	await shareButton(page).click();
	const popover = page.getByRole("dialog");
	await popover.getByRole("radio", { name: "Export", exact: true }).click();
	return popover;
};

test.describe("Sharing a catalog on DocPortal", () => {
	test("tells a reader the button shares a link or a file, with nothing about access", async ({ page }) => {
		await openPage(page, catalog);

		await shareButton(page).hover();
		const tooltip = page.getByRole("tooltip");
		await expect(tooltip).toContainText("Click to share content as a link or export it to a file.");
		await expect(tooltip).not.toContainText("access");
		await expect(tooltip).not.toContainText("Publish");
	});

	test("offers a reader PDF and DOCX without the archive and downloads the DOCX", async ({ page }) => {
		await openPage(page, catalog);
		const popover = await openExport(page);

		await expect(popover.getByRole("radio", { name: "PDF", exact: true })).toBeVisible();
		await expect(popover.getByRole("radio", { name: "ZIP archive", exact: true })).toHaveCount(0);

		await popover.getByRole("tab", { name: "Article", exact: true }).click();
		await popover.getByRole("radio", { name: "Word (DOCX)", exact: true }).click();
		const download = page.waitForEvent("download");
		await popover.getByRole("button", { name: "Download DOCX" }).click();

		expect((await download).suggestedFilename()).toMatch(/\.docx$/);
	});

	test("downloads the open section as DOCX", async ({ page }) => {
		await openPage(page, SECTION);
		const popover = await openExport(page);

		await popover.getByRole("tab", { name: "Section", exact: true }).click();
		await popover.getByRole("radio", { name: "Word (DOCX)", exact: true }).click();
		await expect(popover.getByText(/^The section with its child articles in one file\./)).toBeVisible();
		await popover.getByRole("button", { name: "Download DOCX" }).click();

		const unsupported = page.getByRole("dialog", { name: "Unsupported elements in articles" });
		await expect(unsupported, "the section holds elements DOCX leaves out").toBeVisible();
		const download = page.waitForEvent("download");
		await unsupported.getByRole("button", { name: "Continue" }).click();

		expect((await download).suggestedFilename()).toMatch(/\.docx$/);
	});

	test("prints the open article to PDF", async ({ page }) => {
		test.setTimeout(PRINT_CATALOG + 30_000);
		// The export stops right before the browser's print dialog, which would block the page.
		await page.addInitScript(() => localStorage.setItem("NO_PRINT", "true"));
		await openPage(page, ARTICLE);
		const title = (await page.getByRole("heading", { level: 1 }).first().textContent())?.trim();
		const popover = await openExport(page);

		await popover.getByRole("tab", { name: "Article", exact: true }).click();
		await popover.getByRole("radio", { name: "PDF", exact: true }).click();
		await popover.getByRole("button", { name: "Download PDF" }).click();

		const preview = page.getByRole("region", { name: "Print preview" });
		await expect(preview.getByRole("button", { name: "Close", exact: true })).toBeVisible({
			timeout: PRINT_CATALOG,
		});
		expect(title, "the article has a title to look for").toBeTruthy();
		await expect(preview.getByRole("heading", { level: 1, name: title })).toBeVisible();
	});
});
