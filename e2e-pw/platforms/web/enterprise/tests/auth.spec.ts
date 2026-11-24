import { SSO_LOGIN } from "@utils/budgets";
import { expect, type Page } from "playwright/test";
import { enterpriseTest } from "../fixtures/enterprise.fixture";
import type { EnterpriseRole } from "../pom/enterprise.pom";

enterpriseTest.use({ verboseLogging: true });

const roles: { role: EnterpriseRole; catalog: string }[] = [
	{ role: "workspaceOwner", catalog: "reader" },
	{ role: "catalogOwner", catalog: "catalog-owner" },
	{ role: "editor", catalog: "editor" },
	{ role: "reviewer", catalog: "reviewer" },
	{ role: "reader", catalog: "reader" },
];
const catalogs = ["catalog-owner", "editor", "reviewer", "reader"];

const openLogin = async (page: Page) => {
	await expect(page.getByRole("button", { name: "Sign in with SSO" })).toBeVisible({ timeout: SSO_LOGIN });
	await page.getByRole("button", { name: "Sign in with SSO" }).click({ timeout: SSO_LOGIN });
	await expect(page.getByRole("heading", { name: "Test sign in" })).toBeVisible();
};

enterpriseTest.describe("GES test authentication", () => {
	for (const { role, catalog } of roles) {
		enterpriseTest(`logs in as ${role}`, async ({ creds, page }) => {
			await page.goto("/");
			const startUrl = page.url();
			await openLogin(page);

			const user = creds.forRole(role);
			await page.getByRole("textbox", { name: "Username" }).fill(user.username);
			await page.getByLabel("Password").fill(user.password);
			await page.getByRole("button", { name: "Sign in" }).click();

			await page.waitForURL(startUrl);
			for (const catalogName of catalogs) {
				const catalogHeading = page.getByRole("heading", { name: catalogName, exact: true });
				if (role === "workspaceOwner" || catalogName === catalog) await expect(catalogHeading).toBeVisible();
				else await expect(catalogHeading).toBeHidden();
			}
		});
	}

	enterpriseTest("rejects invalid credentials", async ({ creds, page }) => {
		await page.goto("/");
		await openLogin(page);
		await page.getByRole("textbox", { name: "Username" }).fill(creds.reader.username);
		await page.getByLabel("Password").fill("wrong-password");
		await page.getByRole("button", { name: "Sign in" }).click();

		await expect(page.getByRole("alert")).toHaveText("Invalid username or password");
		await expect(page).toHaveURL(new RegExp(`${creds.authEndpointUrl}/sso/login`));
	});

	enterpriseTest("logs out and invalidates the session", async ({ creds, page }) => {
		await page.goto("/");
		const startUrl = page.url();
		await openLogin(page);
		await page.getByRole("textbox", { name: "Username" }).fill(creds.workspaceOwner.username);
		await page.getByLabel("Password").fill(creds.workspaceOwner.password);
		await page.getByRole("button", { name: "Sign in" }).click();
		await page.waitForURL(startUrl);

		await page.getByRole("button", { name: "Account" }).click();
		await page.getByRole("menuitem", { name: "Sign out" }).click();
		await page.getByRole("button", { name: "Exit" }).click();
		await openLogin(page);
	});
});
