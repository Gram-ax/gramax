/**
 * The share popover on a built site: the reader's way to a link and to a file. A built site has no server, so
 * the export runs on what the build wrote — checked here against the site the `static-e2e-pw` job builds.
 */
import { expect, type Page } from "@playwright/test";
import { baseTest as test } from "@static/fixtures/base.fixture";
import { PRINT_CATALOG } from "@utils/budgets";
import { gotoWhenReady } from "@utils/navigation";

// The catalog the job builds. The fallback is what a local run against the same fixture produces.
const catalogName = process.env.GX_E2E_GIT_TEST_REPO ?? "catalog";
const ARTICLE = `/${catalogName}/terms`;

const shareButton = (page: Page) => page.getByRole("button", { name: "Share", exact: true });

/** A built site hydrates after its HTML lands: the first click can reach a button that has no handler yet. */
const openShare = async (page: Page) => {
	const popover = page.getByRole("dialog");
	await expect(async () => {
		if (!(await popover.isVisible())) await shareButton(page).click();
		await expect(popover).toBeVisible({ timeout: 5000 });
	}).toPass({ timeout: 30_000 });
	return popover;
};

const openExport = async (page: Page) => {
	const popover = await openShare(page);
	await popover.getByRole("radio", { name: "Export", exact: true }).click();
	return popover;
};

test.describe("Sharing a catalog on a built site", () => {
	test("tells a reader the button shares a link or a file, with nothing about access", async ({ page }) => {
		await gotoWhenReady(page, ARTICLE);

		const tooltip = page.getByRole("tooltip");
		await expect(async () => {
			await shareButton(page).hover();
			await expect(tooltip).toBeVisible({ timeout: 5000 });
		}).toPass({ timeout: 30_000 });
		await expect(tooltip).toContainText("Click to share content as a link or export it to a file.");
		await expect(tooltip).not.toContainText("access");
		await expect(tooltip).not.toContainText("Publish");
	});

	test("offers PDF and DOCX without the archive", async ({ page }) => {
		await gotoWhenReady(page, ARTICLE);
		const popover = await openExport(page);

		await expect(popover.getByRole("radio", { name: "PDF", exact: true })).toBeVisible();
		await expect(popover.getByRole("radio", { name: "Word (DOCX)", exact: true })).toBeVisible();
		await expect(popover.getByRole("radio", { name: "ZIP archive", exact: true })).toHaveCount(0);
	});

	test("downloads the open article as DOCX", async ({ page }) => {
		await gotoWhenReady(page, ARTICLE);
		const popover = await openExport(page);
		await popover.getByRole("tab", { name: "Article", exact: true }).click();
		await popover.getByRole("radio", { name: "Word (DOCX)", exact: true }).click();

		const download = page.waitForEvent("download");
		await popover.getByRole("button", { name: "Download DOCX" }).click();

		expect((await download).suggestedFilename()).toMatch(/\.docx$/);
	});

	test("prints the open article to PDF", async ({ page }) => {
		test.setTimeout(PRINT_CATALOG + 30_000);
		// The export stops right before the browser's print dialog, which would block the page.
		await page.addInitScript(() => localStorage.setItem("NO_PRINT", "true"));
		await gotoWhenReady(page, ARTICLE);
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
