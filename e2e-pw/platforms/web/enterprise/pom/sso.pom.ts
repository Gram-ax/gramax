import { expect, type Locator, type Page } from "@playwright/test";
import { SSO_LOGIN } from "@utils/budgets";
import type { Creds } from "./enterprise.pom";

export class SsoPom {
	constructor(private _page: Page) {}

	get signInButton(): Locator {
		return this._page.getByRole("button", { name: "Sign in with SSO" });
	}

	get accountButton(): Locator {
		return this._page.getByRole("button", { name: "Account" });
	}

	/** Ends on the page sign-in started from, with the enterprise workspace open. */
	async signIn(creds: Creds): Promise<void> {
		const startUrl = this._page.url();

		await expect(this.signInButton).toBeVisible({ timeout: SSO_LOGIN });
		await this.signInButton.click({ timeout: SSO_LOGIN });
		await expect(this._page.getByRole("heading", { name: "Test sign in" })).toBeVisible({ timeout: SSO_LOGIN });

		await this._page.getByRole("textbox", { name: "Username" }).fill(creds.username);
		await this._page.getByLabel("Password").fill(creds.password);
		await this._page.getByRole("button", { name: "Sign in" }).click({ timeout: SSO_LOGIN });

		await this._page.waitForURL(startUrl, { timeout: SSO_LOGIN });
		// The account button is there signed out too; the sign-in button going away is what says it worked.
		await expect(this.accountButton).toBeVisible({ timeout: SSO_LOGIN });
		await expect(this.signInButton).toHaveCount(0, { timeout: SSO_LOGIN });
	}

	async signOut(workspaceName: string): Promise<void> {
		await this.accountButton.click();
		await this._page.getByRole("menuitem", { name: "Sign out" }).click();

		await expect(this._page.getByRole("heading", { name: `Sign out of space «${workspaceName}»?` })).toBeVisible();
		await this._page.getByRole("button", { name: "Exit" }).click();
		await expect(this.signInButton).toBeVisible({ timeout: SSO_LOGIN });
	}
}
