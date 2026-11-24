import { expect, test } from "@playwright/test";
import BaseSharedPage from "@shared-pom/page";
import { gotoWhenReady } from "@utils/navigation";

// The formats themselves are dateUtils.unit's. en-GB is the locale that tells the browser locale from the UI
// language: an English UI read as en-US would give 9/8/2026, while ru-RU gives 08.09.2026 from either source.
const date = "08/09/2026";

test.describe("Dates in en-GB", () => {
	test.use({ locale: "en-GB", timezoneId: "UTC" });

	test("shows a date property in the browser locale after loading and reloading", async ({ page, baseURL }) => {
		const basePage = new BaseSharedPage(page, baseURL);
		await gotoWhenReady(page, "/");
		await page.evaluate(() => window.localStorage.setItem("NO_DESKTOP", "1"));
		await basePage.createFileTree(page, {
			"date-locale": {
				".doc-root.yaml":
					"title: Date locale\nproperties:\n  - id: deadline\n    name: Deadline\n    type: Date\n",
				"article.md":
					"---\ntitle: Date locale\nproperties:\n  - id: deadline\n    value:\n      - '2026-09-08'\n---\n\nDate locale example.\n",
			},
		});
		await basePage.goto("/date-locale/article");
		await basePage.waitForLoad();
		await page.getByRole("button", { name: /^(Properties|Свойства)$/ }).click();
		await expect(page.getByRole("button", { name: date, exact: true })).toBeVisible();
		await page.reload();
		await basePage.waitForLoad();
		await page.getByRole("button", { name: /^(Properties|Свойства)$/ }).click();
		await expect(page.getByRole("button", { name: date, exact: true })).toBeVisible();
	});
});
