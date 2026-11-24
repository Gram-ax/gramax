import { expect, type Page } from "@playwright/test";
import { baseTest as test } from "@static/fixtures/base.fixture";

const catalogName = process.env.GX_E2E_GIT_TEST_REPO ?? "catalog";
const catalogUrl = `/${catalogName}/`;
const customBackground = "rgb(17, 91, 183)";

const backgroundColor = (page: Page) => page.evaluate(() => getComputedStyle(document.body).backgroundColor);

test.describe("Custom CSS on a static site", () => {
	test.describe("First render", () => {
		test.use({ javaScriptEnabled: false });

		test("applies the custom background from the initial HTML", async ({ page }) => {
			await page.goto(catalogUrl);

			expect(await backgroundColor(page)).toBe(customBackground);
		});
	});

	test("keeps the custom background after the app starts", async ({ page }) => {
		await page.goto(catalogUrl);

		const searchDialog = page.getByRole("dialog");
		await expect(async () => {
			if (!(await searchDialog.isVisible())) await page.keyboard.press("ControlOrMeta+Slash");
			await expect(searchDialog).toBeVisible({ timeout: 500 });
		}).toPass();

		expect(await backgroundColor(page)).toBe(customBackground);
	});
});
