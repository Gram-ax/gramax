import { expect, type Locator, type Page } from "@playwright/test";
import { SSO_LOGIN } from "@utils/budgets";
import { waitForSignInCode } from "../utils/mailpit";

export class GesCloudSignInPom {
	constructor(private readonly _page: Page) {}

	get continueWithEmailButton(): Locator {
		return this._page.getByRole("button", { name: "Continue with email" });
	}

	get backButton(): Locator {
		return this._page.getByRole("button", { name: "Back", exact: true });
	}

	get emailInput(): Locator {
		return this._page.getByRole("textbox", { name: "Email", exact: true });
	}

	get getCodeButton(): Locator {
		return this._page.getByRole("button", { name: "Get code" });
	}

	get checkEmailHeading(): Locator {
		return this._page.getByRole("heading", { name: "Check your email" });
	}

	get codeInput(): Locator {
		return this._page.getByLabel("Code from the email");
	}

	get changeEmailButton(): Locator {
		return this._page.getByRole("button", { name: "Change email" });
	}

	/** "Retry in 0:42" on the email form, "Resend in 0:42" and "Send a new code in 0:42" on the code screen. */
	countdownButton(label: "Retry in" | "Resend in" | "Send a new code in"): Locator {
		return this._page.getByRole("button", { name: new RegExp(`^${label} \\d+:\\d{2}$`) });
	}

	message(text: string): Locator {
		return this._page.getByText(text, { exact: true });
	}

	async openEmailForm(): Promise<void> {
		await this.continueWithEmailButton.click({ timeout: SSO_LOGIN });
		await expect(this.emailInput).toBeVisible();
	}

	/** From the sign-in methods to the code screen. */
	async requestCode(email: string): Promise<void> {
		await this.openEmailForm();
		await this.emailInput.fill(email);
		await this.getCodeButton.click();
		await expect(this.checkEmailHeading).toBeVisible({ timeout: SSO_LOGIN });
	}

	/** Types the code digit by digit; the screen submits it as soon as the last one is in. */
	async enterCode(code: string): Promise<void> {
		await this.codeInput.pressSequentially(code);
	}

	async signInWithEmail(email: string): Promise<void> {
		await this.requestCode(email);
		await this.enterCode(await waitForSignInCode(email));
	}
}
