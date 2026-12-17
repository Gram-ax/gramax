import { expect, type Page, type Response } from "@playwright/test";
import { GES_CLOUD_SIGN_UP } from "@utils/budgets";
import { withFileLock } from "@web/enterprise/utils/toolsRepoLock";
import { WorkspacePom } from "@web/pom/workspace.pom";
import { gesCloudTest, skipAgentChatAutoOpen } from "../fixtures/gesCloud.fixture";

const SIGN_UP_LOCK = "ges-cloud-sign-up";
const CREATE_ORGANIZATION_PATH = "/enterprise-cloud/user/organizations/create";

const hasPath = (response: Response, path: string) => new URL(response.url()).pathname === path;

const uniqueOrganizationName = () =>
	`E2E Created Org ${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

const openCreateOrganizationDialog = async (page: Page) => {
	const organizationSwitch = page.getByTestId(WorkspacePom.SwitchWorkspaceTriggerTestId);
	await organizationSwitch.click();
	await page.getByRole("menuitem", { name: "Create organization", exact: true }).click();
	return {
		dialog: page.getByRole("dialog", { name: "New organization" }),
		organizationSwitch,
	};
};

const createOrganization = async (page: Page, name: string) => {
	const { dialog, organizationSwitch } = await openCreateOrganizationDialog(page);
	const nameInput = dialog.getByRole("textbox", { name: "Name", exact: true });
	const createButton = dialog.getByRole("button", { name: "Create", exact: true });
	await expect(createButton).toBeDisabled();
	await nameInput.fill(name);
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
	return { organizationSwitch };
};

const refuseSwitchOrganization = async (page: Page) => {
	await page.evaluate(async () => {
		const commands = await window.debug.commands();
		commands.enterpriseCloud.switchOrganization.do = async () => "forbidden";
	});
};

gesCloudTest.describe("GES Cloud organization creation", () => {
	gesCloudTest("creates an organization and switches to it", async ({ page, email, signUp }) => {
		await skipAgentChatAutoOpen(page.context(), email);
		await signUp(email);
		const originalOrigin = new URL(page.url()).origin;
		await expect(page.getByTestId(WorkspacePom.SwitchWorkspaceTriggerTestId)).toBeVisible({
			timeout: GES_CLOUD_SIGN_UP,
		});
		const name = uniqueOrganizationName();
		await createOrganization(page, name);
		await expect(page).not.toHaveURL((url) => url.origin === originalOrigin, { timeout: GES_CLOUD_SIGN_UP });
		await expect(page.getByRole("dialog")).toHaveCount(0, { timeout: GES_CLOUD_SIGN_UP });
		await expect(page.getByTestId(WorkspacePom.SwitchWorkspaceTriggerTestId)).toHaveText(name, {
			timeout: GES_CLOUD_SIGN_UP,
		});
	});

	gesCloudTest(
		"keeps the created organization in the switch when switching fails",
		async ({ page, email, signUp }) => {
			await skipAgentChatAutoOpen(page.context(), email);
			await signUp(email);
			const originalOrigin = new URL(page.url()).origin;
			await refuseSwitchOrganization(page);
			const name = uniqueOrganizationName();
			const { organizationSwitch } = await createOrganization(page, name);

			await expect(page).toHaveURL((url) => url.origin === originalOrigin);
			const refusalDialog = page.getByRole("dialog", { name: "Organization not found" });
			await expect(refusalDialog).toBeVisible({ timeout: GES_CLOUD_SIGN_UP });
			await refusalDialog.getByRole("button", { name: "Okay", exact: true }).click();
			await expect(page.getByRole("dialog")).toHaveCount(0);
			await organizationSwitch.click();
			await expect(page.getByRole("menuitem", { name, exact: true })).toBeVisible();
		},
	);

	gesCloudTest("shows an error in the form when creation fails", async ({ seededPage: page }) => {
		await page.route(
			(url) => url.pathname === CREATE_ORGANIZATION_PATH,
			(route) => route.fulfill({ status: 500, json: {} }),
			{ times: 1 },
		);
		const { dialog } = await openCreateOrganizationDialog(page);
		await dialog.getByRole("textbox", { name: "Name", exact: true }).fill(uniqueOrganizationName());

		await dialog.getByRole("button", { name: "Create", exact: true }).click();

		await expect(dialog.getByRole("alert")).toBeVisible();
		await expect(dialog).toBeVisible();
	});
});
