import { expect, type Locator, type Page } from "@playwright/test";
import { REMOTE_LIST } from "@utils/budgets";
import { GesCloudOrgSettingsPom } from "./orgSettings.pom";

export class GesCloudMembersPom extends GesCloudOrgSettingsPom {
	constructor(private readonly _membersPage: Page) {
		super(_membersPage);
	}

	get table(): Locator {
		return this.dialog.getByRole("table");
	}

	get rows(): Locator {
		return this.table
			.getByRole("row")
			.filter({ has: this._membersPage.getByRole("checkbox", { name: "Select row" }) });
	}

	get searchInput(): Locator {
		return this.dialog.getByPlaceholder("Find users");
	}

	get inviteForm(): Locator {
		return this._membersPage.getByRole("dialog", { name: "Invite user", exact: true });
	}

	get emailInput(): Locator {
		return this.inviteForm.getByRole("textbox", { name: "Email", exact: true });
	}

	get editorSwitch(): Locator {
		return this.inviteForm.getByRole("switch", { name: /^Editor / });
	}

	get submitInvite(): Locator {
		return this.inviteForm.getByRole("button", { name: "Invite", exact: true });
	}

	get editForm(): Locator {
		return this._membersPage.getByRole("dialog", { name: /^Edit user / });
	}

	get editEmailInput(): Locator {
		return this.editForm.getByRole("textbox", { name: "Email", exact: true });
	}

	get editEditorSwitch(): Locator {
		return this.editForm.getByRole("switch", { name: /^Editor / });
	}

	get editAdminSwitch(): Locator {
		return this.editForm.getByRole("switch", { name: /^Admin / });
	}

	get editAiSwitch(): Locator {
		return this.editForm.getByRole("switch", { name: /^AI agent access / });
	}

	get closeConfirmation(): Locator {
		return this._membersPage.getByRole("alertdialog", { name: "Close without saving?", exact: true });
	}

	get deleteConfirmation(): Locator {
		return this._membersPage.getByRole("alertdialog", { name: "Confirm deletion", exact: true });
	}

	get seatsHeading(): Locator {
		return this.dialog.getByRole("heading", { name: /^Editor seats / });
	}

	/** Shown instead of the table while the owner is the organization's only member. */
	get onlyOwnerState(): Locator {
		return this.dialog.getByRole("heading", { name: "It's just you here for now", exact: true });
	}

	get emptySearchState(): Locator {
		return this.dialog.getByRole("heading", { name: "No results found", exact: true });
	}

	row(email: string): Locator {
		return this.rows.filter({ has: this._membersPage.getByRole("cell", { name: email, exact: true }) });
	}

	async open(): Promise<void> {
		await super.open();
		await this.openTab("Users");
		await expect(this.rows.first().or(this.onlyOwnerState)).toBeVisible({ timeout: REMOTE_LIST });
		if (await this.onlyOwnerState.isVisible()) return;
		// Access settings load separately from members and determine the default editor role.
		await expect(this.dialog.getByRole("heading", { name: /^Editor seats [1-9]\d*\/[1-9]\d*$/ })).toBeVisible({
			timeout: REMOTE_LIST,
		});
	}

	/** "Invite" above the table, or "Invite colleagues" of the empty state. */
	get inviteButton(): Locator {
		return this.dialog.getByRole("button", { name: /^Invite( colleagues)?$/ });
	}

	async openInvite(): Promise<void> {
		await this.inviteButton.click();
		await expect(this.inviteForm).toBeVisible();
	}

	async invite(email: string, role: "reader" | "editor" = "reader"): Promise<void> {
		await this.openInvite();
		await this.emailInput.fill(email);
		await this.editorSwitch.setChecked(role === "editor");
		await this.submitInvite.click();
		await expect(this.inviteForm).toBeHidden({ timeout: REMOTE_LIST });
		await expect(this.row(email.trim())).toBeVisible();
	}

	async refresh(): Promise<void> {
		await this.dialog.getByRole("button", { name: "Refresh", exact: true }).click();
		await expect(this.rows.first()).toBeVisible({ timeout: REMOTE_LIST });
	}

	async editMember(email: string): Promise<void> {
		// Only the pencil cell opens the card; the first cell is the selection checkbox.
		await this.row(email).getByRole("cell").nth(1).click();
		await expect(this.editForm).toBeVisible();
	}

	async saveMember(): Promise<void> {
		await this.editForm.getByRole("button", { name: "Save", exact: true }).click();
		await expect(this.editForm).toBeHidden({ timeout: REMOTE_LIST });
	}

	async selectMembers(emails: string[]): Promise<void> {
		for (const email of emails) await this.row(email).getByRole("checkbox", { name: "Select row" }).check();
	}

	async openDelete(): Promise<void> {
		await this.dialog.getByRole("button", { name: /^Delete\b/ }).click();
		await expect(this.deleteConfirmation).toBeVisible();
	}

	async confirmDelete(): Promise<void> {
		await this.deleteConfirmation.getByRole("button", { name: "Delete", exact: true }).click();
		await expect(this.deleteConfirmation).toBeHidden({ timeout: REMOTE_LIST });
	}

	async answerCloseConfirmation(answer: "Cancel" | "Close without saving"): Promise<void> {
		await this.closeConfirmation.getByRole("button", { name: answer, exact: true }).click();
		await expect(this.closeConfirmation).toBeHidden();
	}

	async reload(): Promise<void> {
		await this._membersPage.reload();
		await this.open();
	}
}
