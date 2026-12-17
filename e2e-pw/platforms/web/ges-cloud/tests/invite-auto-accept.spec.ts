import { expect } from "@playwright/test";
import { CATALOG_OPEN, GES_CLOUD_SIGN_UP } from "@utils/budgets";
import { gotoWhenReady } from "@utils/navigation";
import { catalogAccessTest as test } from "../fixtures/catalogAccess.fixture";
import { skipAgentChatAutoOpen } from "../fixtures/gesCloud.fixture";
import { GesCloudMembersPom } from "../pom/members.pom";
import { GesCloudSignInPom } from "../pom/signIn.pom";
import { saveCatalogAccess } from "../utils/catalogAccess";
import { loadAndOpenCatalog } from "../utils/catalogCard";
import { waitForInviteUrl, waitForSignInCode } from "../utils/mailpit";

const newEmail = (prefix: string) => `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;

const confirmCatalogLoad = async (page: import("@playwright/test").Page) => {
	const loadDialog = page.getByRole("alertdialog", { name: "Load catalog?" });
	await expect(loadDialog).toBeVisible({ timeout: CATALOG_OPEN });
	await loadDialog.getByRole("button", { name: "Load", exact: true }).click();
};

test.describe("GES Cloud auto-accept pending invitation on direct catalog link", () => {
	test.describe.configure({ mode: "default" });

	test("auto-accepts a pending invitation for a new user opening a direct catalog link", async ({
		member,
		page,
		catalogs: [catalog],
		disposableMembers,
	}) => {
		await gotoWhenReady(member.page, member.organizationUrl);
		await loadAndOpenCatalog(member.page, catalog.title);
		await expect(member.page.getByRole("main")).toContainText("Prepared content.", { timeout: CATALOG_OPEN });
		const catalogUrl = member.page.url();

		const email = newEmail("auto-accept-new");
		disposableMembers.push(email);
		const settings = new GesCloudMembersPom(member.page);
		await settings.open();
		await settings.invite(email, "reader");
		await expect(settings.row(email).getByRole("cell", { name: "Invited", exact: true })).toBeVisible();
		expect(
			await saveCatalogAccess(member.page, catalog.repository, [
				{ email: member.email, role: "catalogOwner" },
				{ email, role: "reader" },
			]),
		).toBe(200);
		// Wait for the invitation email so the sign-in code is deterministically the second message in Mailpit.
		await waitForInviteUrl(email);

		await skipAgentChatAutoOpen(page.context(), email);
		await gotoWhenReady(page, catalogUrl);
		const signIn = new GesCloudSignInPom(page);
		await signIn.requestCode(email);
		await signIn.enterCode(await waitForSignInCode(email, 2));

		await page.waitForURL((url) => url.hostname === `${member.organizationId}.gramax.com`, {
			timeout: GES_CLOUD_SIGN_UP,
		});
		expect(new URL(page.url()).searchParams.get("organizationAccessDenied")).toBeNull();
		await confirmCatalogLoad(page);
		await expect(page.getByRole("main")).toContainText("Prepared content.", { timeout: CATALOG_OPEN });

		await settings.refresh();
		await expect(settings.row(email).getByRole("cell", { name: "Active", exact: true })).toBeVisible();
	});

	test("auto-accepts a pending invitation for an already signed-in user opening a direct catalog link", async ({
		member,
		page,
		signUp,
		catalogs: [, catalog],
		disposableMembers,
	}) => {
		const email = newEmail("auto-accept-existing");
		await skipAgentChatAutoOpen(page.context(), email);
		await signUp(email);

		await gotoWhenReady(member.page, member.organizationUrl);
		await loadAndOpenCatalog(member.page, catalog.title);
		await expect(member.page.getByRole("main")).toContainText("Prepared content.", { timeout: CATALOG_OPEN });
		const catalogUrl = member.page.url();

		disposableMembers.push(email);
		const settings = new GesCloudMembersPom(member.page);
		await settings.open();
		await settings.invite(email, "reader");
		await expect(settings.row(email).getByRole("cell", { name: "Invited", exact: true })).toBeVisible();
		expect(
			await saveCatalogAccess(member.page, catalog.repository, [
				{ email: member.email, role: "catalogOwner" },
				{ email, role: "reader" },
			]),
		).toBe(200);

		await gotoWhenReady(page, catalogUrl);
		await page.waitForURL((url) => url.hostname === `${member.organizationId}.gramax.com`, {
			timeout: GES_CLOUD_SIGN_UP,
		});
		expect(new URL(page.url()).searchParams.get("organizationAccessDenied")).toBeNull();
		await confirmCatalogLoad(page);
		await expect(page.getByRole("main")).toContainText("Prepared content.", { timeout: CATALOG_OPEN });

		await settings.refresh();
		await expect(settings.row(email).getByRole("cell", { name: "Active", exact: true })).toBeVisible();
	});
});
