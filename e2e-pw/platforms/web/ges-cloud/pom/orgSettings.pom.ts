import { expect, type Locator, type Page } from "@playwright/test";
import { REMOTE_LIST } from "@utils/budgets";
import { WorkspacePom } from "@web/pom/workspace.pom";

export type OrgSettingsTab = "Organization" | "Catalogs" | "Users" | "Billing" | "Access tokens";

/** The organization settings an owner opens from the account menu, on its "Organization" tab. */
export class GesCloudOrgSettingsPom {
	constructor(private readonly _page: Page) {}

	get dialog(): Locator {
		return this._page.getByRole("dialog", { name: "Organization settings" });
	}

	get nameInput(): Locator {
		return this.dialog.getByLabel("Organization name");
	}

	get saveButton(): Locator {
		return this.dialog.getByRole("button", { name: "Save", exact: true });
	}

	/** The question the "Organization" tab asks before an edited name is left behind. */
	get unsavedChanges(): Locator {
		return this._page.getByRole("alertdialog", { name: "Save changes?" });
	}

	/** The organization switch of the top menu, named after the current organization. */
	get organizationSwitch(): Locator {
		return this._page.getByTestId(WorkspacePom.SwitchWorkspaceTriggerTestId);
	}

	heading(tab: OrgSettingsTab): Locator {
		return this.dialog.getByRole("heading", { name: tab, exact: true });
	}

	/** Opens the settings and waits for the organization's name to load into its field. */
	async open(): Promise<void> {
		const account = this._page.getByRole("button", { name: "Account" });
		await expect(account).toBeVisible({ timeout: REMOTE_LIST });
		await account.click();
		// The item stays disabled until the organizations list arrives from the server.
		const settingsItem = this._page.getByRole("menuitem", { name: "Organization settings" });
		await expect(settingsItem).toBeEnabled({ timeout: REMOTE_LIST });
		await settingsItem.click();
		await expect(this.nameInput).not.toHaveValue("", { timeout: REMOTE_LIST });
	}

	async openTab(tab: OrgSettingsTab): Promise<void> {
		await this.dialog.getByRole("button", { name: tab, exact: true }).click();
	}

	async answerUnsavedChanges(answer: "Cancel" | "Don't save" | "Save changes"): Promise<void> {
		await this.unsavedChanges.getByRole("button", { name: answer, exact: true }).click();
		await expect(this.unsavedChanges).toBeHidden();
	}

	/** Saves `name` from the field and waits for the server to take it. */
	async rename(name: string): Promise<void> {
		await this.nameInput.fill(name);
		await this.saveButton.click();
		await expect(this.saveButton).toBeDisabled();
	}
}
