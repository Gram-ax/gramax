import { expect } from "@playwright/test";
import { CATALOG_OPEN } from "@utils/budgets";
import { catalogAccessTest as test } from "../fixtures/catalogAccess.fixture";
import { skipAgentChatAutoOpen } from "../fixtures/gesCloud.fixture";
import { saveCatalogAccess } from "../utils/catalogAccess";
import { loadAndOpenCatalog } from "../utils/catalogCard";
import { signInAs } from "../utils/seedAccount";

const ACCESS_REQUESTS = new Set([
	"/enterprise-cloud/organization/members/get",
	"/enterprise-cloud/organization/repositories/get",
]);

test.describe("GES Cloud sharing without catalog access management", () => {
	for (const role of ["reader", "editor", "catalogOwner"] as const) {
		test(`offers a catalog ${role} link copying without loading access settings`, async ({
			createMember,
			member,
			seedAccount,
			catalogs: [catalog],
		}) => {
			const { email, page } = await createMember({ active: true, editor: role !== "reader" });
			expect(
				await saveCatalogAccess(member.page, catalog.repository, [
					{ email: member.email, role: "catalogOwner" },
					{ email, role },
				]),
			).toBe(200);
			await skipAgentChatAutoOpen(page.context(), email);
			await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
			const accessRequests: string[] = [];
			page.on("request", (request) => {
				if (ACCESS_REQUESTS.has(new URL(request.url()).pathname)) accessRequests.push(request.url());
			});

			await signInAs(page, seedAccount, email);
			await page.bringToFront();
			await loadAndOpenCatalog(page, catalog.title);
			await expect(page.getByRole("main")).toContainText("Prepared content.", { timeout: CATALOG_OPEN });
			const articleUrl = page.url();
			const catalogLink = page.getByRole("link", { name: catalog.title, exact: true });
			await expect(catalogLink).toBeVisible();
			const expectedCatalogUrl = new URL(await catalogLink.getAttribute("href"), articleUrl).href;
			await page.getByRole("button", { name: "Share", exact: true }).click();
			const popover = page.getByRole("dialog");
			await expect(
				popover.getByText("Copy the catalog or article link to send it to your colleagues."),
			).toBeVisible();
			await expect(popover.getByText("Catalog in the Gramax knowledge base")).toBeVisible();
			await expect(popover.getByText(catalog.title, { exact: true })).toBeVisible();
			await expect(popover.getByPlaceholder("Invite by name or email")).toHaveCount(0);
			await expect(popover.getByText(/^Users with access/)).toHaveCount(0);
			await expect(popover.getByRole("alert")).toHaveCount(0);

			const copyLink = popover.getByRole("button", { name: "Copy link", exact: true });
			const linkCopied = popover.getByRole("button", { name: "Link copied", exact: true });
			await copyLink.click();
			await expect(linkCopied).toBeVisible();
			const catalogUrl = await page.evaluate(() => navigator.clipboard.readText());
			expect(catalogUrl).toBe(expectedCatalogUrl);

			await popover.getByRole("tab", { name: "Article", exact: true }).click();
			await expect(popover.getByText("Article in the Gramax knowledge base")).toBeVisible();
			await expect(linkCopied).toBeHidden();
			await copyLink.click();
			await expect(linkCopied).toBeVisible();
			expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(articleUrl);

			await page.keyboard.press("Escape");
			await expect(popover).toBeHidden();
			await page.getByRole("button", { name: "Share", exact: true }).click();
			await expect(copyLink).toBeVisible();
			await page.evaluate(() => window.dispatchEvent(new Event("focus")));
			await expect(copyLink).toBeVisible();
			expect(
				accessRequests,
				"members without organization admin rights need no access settings to copy a link",
			).toEqual([]);
		});
	}
});
