import { expect, type Locator, type Page } from "@playwright/test";
import { REMOTE_LIST } from "@utils/budgets";
import { GesCloudOrgSettingsPom } from "./orgSettings.pom";

export type CatalogRoleName = "Catalog owner" | "Editor" | "Reader";

/** The "Catalogs" tab of the organization settings and the card of a catalog's accesses. */
export class GesCloudCatalogsPom extends GesCloudOrgSettingsPom {
	constructor(private readonly _catalogsPage: Page) {
		super(_catalogsPage);
	}

	get rows(): Locator {
		return this.dialog
			.getByRole("table")
			.getByRole("row")
			.filter({ has: this._catalogsPage.getByRole("checkbox", { name: "Select row" }) });
	}

	row(title: string): Locator {
		return this.rows.filter({ has: this._catalogsPage.getByRole("cell", { name: title, exact: true }) });
	}

	/** The card of the catalog being edited. */
	get card(): Locator {
		return this._catalogsPage.getByRole("dialog", { name: /^Edit catalog / });
	}

	/** The row of a user who has access to the catalog open in the card. */
	cardRow(email: string): Locator {
		return this.card
			.getByRole("row")
			.filter({ has: this._catalogsPage.getByRole("cell", { name: email, exact: true }) });
	}

	roleOf(email: string): Locator {
		return this.cardRow(email).getByRole("combobox");
	}

	get userPicker(): Locator {
		return this._catalogsPage.getByRole("dialog", { name: "Add accesses to users", exact: true });
	}

	async open(): Promise<void> {
		await super.open();
		await this.openTab("Catalogs");
		await expect(this.rows.first()).toBeVisible({ timeout: REMOTE_LIST });
	}

	async reload(): Promise<void> {
		await this._catalogsPage.reload();
		await this.open();
	}

	async openCatalog(title: string): Promise<void> {
		await this.row(title).getByRole("button", { name: "Edit", exact: true }).click();
		await expect(this.card).toBeVisible();
	}

	/** An option of the role list the picker opened for a user. */
	roleOption(role: CatalogRoleName): Locator {
		return this._catalogsPage.getByRole("option", { name: role, exact: true });
	}

	/** Selects the user in the card's user picker and opens the list of roles the user can get. */
	async pickUser(email: string): Promise<void> {
		await this.card.getByRole("button", { name: "Add", exact: true }).click();
		await expect(this.userPicker).toBeVisible();
		await this.userPicker.getByRole("textbox", { name: "Search by email or name..." }).fill(email);
		const row = this.userPicker
			.getByRole("row")
			.filter({ has: this._catalogsPage.getByRole("cell", { name: email, exact: true }) });
		await row.getByRole("checkbox", { name: "Select row" }).check();
		await row.getByRole("combobox").click();
		await expect(this.roleOption("Reader")).toBeVisible();
	}

	async addUser(email: string, role: CatalogRoleName): Promise<void> {
		await this.pickUser(email);
		await this.roleOption(role).click();
		await this.userPicker.getByRole("button", { name: "Add 1", exact: true }).click();
		await expect(this.userPicker).toBeHidden();
		await expect(this.roleOf(email)).toHaveText(role);
	}

	async removeUsers(emails: string[]): Promise<void> {
		for (const email of emails) await this.cardRow(email).getByRole("checkbox", { name: "Select row" }).check();
		await this.card.getByRole("button", { name: /^Delete\b/ }).click();
		for (const email of emails) await expect(this.cardRow(email)).toHaveCount(0);
	}

	async closeCatalogWithoutSaving(): Promise<void> {
		await this.card.getByRole("button", { name: "Cancel", exact: true }).click();
		const confirmation = this._catalogsPage.getByRole("alertdialog", {
			name: "Close without saving?",
			exact: true,
		});
		await confirmation.getByRole("button", { name: "Close without saving", exact: true }).click();
		await expect(this.card).toBeHidden();
	}

	async saveCatalog(): Promise<void> {
		await this.card.getByRole("button", { name: "Save", exact: true }).click();
		await expect(this.card).toBeHidden({ timeout: REMOTE_LIST });
	}
}
