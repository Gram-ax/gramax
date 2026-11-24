import { expect, type Locator, type Page } from "@playwright/test";
import { REMOTE_LIST } from "@utils/budgets";
import { GesCloudOrgSettingsPom } from "./orgSettings.pom";

/** The "Billing" tab of the organization settings. */
export class GesCloudBillingPom extends GesCloudOrgSettingsPom {
	constructor(private readonly _billingPage: Page) {
		super(_billingPage);
	}

	get yearlySwitch(): Locator {
		return this.dialog.getByRole("switch", { name: "Yearly" });
	}

	get seatsInput(): Locator {
		return this.dialog.getByRole("spinbutton", { name: "Seats count" });
	}

	get payButton(): Locator {
		return this.dialog.getByRole("button", { name: /^Pay\b/ });
	}

	get cancelSubscriptionButton(): Locator {
		return this.dialog.getByRole("button", { name: "Cancel subscription", exact: true });
	}

	get resumeButton(): Locator {
		return this.dialog.getByRole("button", { name: "Resume subscription", exact: true });
	}

	get cancelConfirmation(): Locator {
		return this._billingPage.getByRole("alertdialog", { name: "Cancel subscription" });
	}

	/** The notice the tab shows after a payment from a saved card is accepted. */
	get autopayNotice(): Locator {
		return this._billingPage.getByText("Payment is processing. The changes will be applied in a few seconds");
	}

	get makeAnotherDefaultWarning(): Locator {
		return this._billingPage.getByRole("alertdialog", { name: "Make another payment method default" });
	}

	/** Picks "Delete" in the menu of the payment method titled `method`, e.g. "Visa •••• 4242". */
	async deletePaymentMethod(method: string): Promise<void> {
		await this.dialog.getByRole("button", { name: `${method} actions`, exact: true }).click();
		await this._billingPage.getByRole("menuitem", { name: "Delete", exact: true }).click();
	}

	/** Opens the settings on the "Billing" tab and waits for the plan to load. */
	async open(): Promise<void> {
		await super.open();
		await this.openTab("Billing");
		await expect(this.dialog.getByRole("heading", { name: "Plan", exact: true })).toBeVisible({
			timeout: REMOTE_LIST,
		});
	}

	/** Answers the payer question asked before an organization's first card payment. */
	async choosePayer(payer: "Individual" | "Legal entity"): Promise<void> {
		const question = this._billingPage.getByRole("dialog", { name: "How should the subscription be issued?" });
		await question.getByRole("button", { name: new RegExp(`^${payer}`) }).click();
	}

	/** Confirms the cancellation; the confirmation stays open when the server refuses it. */
	async confirmCancel(): Promise<void> {
		await this.cancelSubscriptionButton.click();
		await this.cancelConfirmation.getByRole("button", { name: "Cancel subscription", exact: true }).click();
	}
}
