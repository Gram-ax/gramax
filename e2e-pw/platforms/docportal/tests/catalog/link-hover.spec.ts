import { waitForHydration } from "@docportal/utils";
import { expect, test } from "@playwright/test";
import { env } from "@utils/utils";

const catalog = env("GX_E2E_GIT_TEST_REPO");

test("an anonymous visitor hovering a link sees its preview and no refusal", async ({ page }) => {
	await page.goto(`/${catalog}/content/new_article_5/links`, { waitUntil: "domcontentloaded" });
	await waitForHydration(page);

	// The preview loads the linked catalog's props in the background; a visitor may not read them.
	const previewRead = page.waitForResponse((response) => response.url().includes("/api/catalog/getProps"));
	const link = page.getByRole("link", { name: "Ссылка 1", exact: true });
	// The preview opens once the pointer rests after moving over the link.
	await link.hover({ position: { x: 5, y: 5 } });
	await link.hover({ position: { x: 10, y: 6 } });
	await previewRead;
	await expect(page.locator(".tooltip-article")).toBeVisible();

	await expect(page.getByRole("dialog")).toHaveCount(0);
	await expect(page.getByRole("alertdialog")).toHaveCount(0);
});
