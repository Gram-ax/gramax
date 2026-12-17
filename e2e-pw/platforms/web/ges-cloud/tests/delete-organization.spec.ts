import { expect, type Page, type Response } from "@playwright/test";
import { GES_CLOUD_SIGN_UP } from "@utils/budgets";
import { withFileLock } from "@web/enterprise/utils/toolsRepoLock";
import { WorkspacePom } from "@web/pom/workspace.pom";
import { gesCloudTest, skipAgentChatAutoOpen } from "../fixtures/gesCloud.fixture";
import { GesCloudOrgSettingsPom } from "../pom/orgSettings.pom";

const SIGN_UP_LOCK = "ges-cloud-sign-up";
const CREATE_ORGANIZATION_PATH = "/enterprise-cloud/user/organizations/create";
const DELETE_ORGANIZATION_PATH = "/enterprise-cloud/organization/delete";

const hasPath = (response: Response, path: string) => new URL(response.url()).pathname === path;

const uniqueOrganizationName = () =>
	`E2E Delete Org ${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

const createOrganization = async (page: Page, name: string) => {
	const organizationSwitch = page.getByTestId(WorkspacePom.SwitchWorkspaceTriggerTestId);
	await organizationSwitch.click();
	await page.getByRole("menuitem", { name: "Create organization", exact: true }).click();

	const dialog = page.getByRole("dialog", { name: "New organization" });
	await dialog.getByRole("textbox", { name: "Name", exact: true }).fill(name);
	const createButton = dialog.getByRole("button", { name: "Create", exact: true });
	await expect(createButton).toBeEnabled();

	const [created] = await withFileLock(SIGN_UP_LOCK, () =>
		Promise.all([
			page.waitForResponse((response) => hasPath(response, CREATE_ORGANIZATION_PATH), {
				timeout: GES_CLOUD_SIGN_UP,
			}),
			createButton.click(),
		]),
	);
	expect(created.ok()).toBe(true);
};

gesCloudTest.describe("GES Cloud organization deletion", () => {
	gesCloudTest("refuses to delete the last owned organization", async ({ page, email, signUp }) => {
		await skipAgentChatAutoOpen(page.context(), email);
		await signUp(email);
		const originalOrigin = new URL(page.url()).origin;
		const settings = new GesCloudOrgSettingsPom(page);
		await settings.open();

		await settings.dialog.getByRole("button", { name: "Delete organization", exact: true }).click();

		const confirmDialog = page.getByRole("alertdialog");
		await expect(confirmDialog).toBeVisible();

		const [response] = await Promise.all([
			page.waitForResponse((res) => hasPath(res, DELETE_ORGANIZATION_PATH)),
			confirmDialog.getByRole("button", { name: "Delete", exact: true }).click(),
		]);
		expect(response.status()).toBe(409);

		await expect(confirmDialog.getByRole("alert")).toContainText("Cannot delete the last organization");
		await expect(page).toHaveURL((url) => url.origin === originalOrigin);

		await confirmDialog.getByRole("button", { name: "Cancel", exact: true }).click();
		await expect(confirmDialog).toBeHidden();
	});

	gesCloudTest(
		"deletes a created organization, switches to the remaining one, and removes it from the list",
		async ({ page, email, signUp }) => {
			await skipAgentChatAutoOpen(page.context(), email);
			await signUp(email);

			const organizationSwitch = page.getByTestId(WorkspacePom.SwitchWorkspaceTriggerTestId);
			await expect(organizationSwitch).toBeVisible({ timeout: GES_CLOUD_SIGN_UP });
			const originalOrigin = new URL(page.url()).origin;
			const originalName = (await organizationSwitch.innerText()).trim();

			const createdName = uniqueOrganizationName();
			await createOrganization(page, createdName);
			await expect(page).not.toHaveURL((url) => url.origin === originalOrigin, { timeout: GES_CLOUD_SIGN_UP });

			await expect(page.getByRole("dialog")).toHaveCount(0, { timeout: GES_CLOUD_SIGN_UP });
			await expect(organizationSwitch).toHaveText(createdName, { timeout: GES_CLOUD_SIGN_UP });
			const createdOrigin = new URL(page.url()).origin;

			const settings = new GesCloudOrgSettingsPom(page);
			await settings.open();

			await settings.dialog.getByRole("button", { name: "Delete organization", exact: true }).click();

			const confirmDialog = page.getByRole("alertdialog");
			await expect(confirmDialog).toBeVisible();

			const [deleted] = await Promise.all([
				page.waitForResponse((res) => hasPath(res, DELETE_ORGANIZATION_PATH)),
				confirmDialog.getByRole("button", { name: "Delete", exact: true }).click(),
			]);
			expect(deleted.ok()).toBe(true);

			await expect(page).toHaveURL((url) => url.origin === originalOrigin, { timeout: GES_CLOUD_SIGN_UP });
			await expect(organizationSwitch).toHaveText(originalName, { timeout: GES_CLOUD_SIGN_UP });

			await organizationSwitch.click();
			await expect(page.getByRole("menuitem", { name: createdName, exact: true })).toHaveCount(0);
			await expect(page.getByRole("menuitem", { name: originalName, exact: true })).toBeVisible();

			const deletedOrgResponse = await page.goto(createdOrigin);
			expect(deletedOrgResponse?.status()).toBe(404);
		},
	);
});
