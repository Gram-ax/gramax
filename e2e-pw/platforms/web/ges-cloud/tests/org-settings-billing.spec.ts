import { expect, type Page } from "@playwright/test";
import { gotoWhenReady } from "@utils/navigation";
import type { GesCloudSeedSubscription } from "../../../../scripts/ges-cloud-seed-config";
import { gesCloudTest, type Member } from "../fixtures/gesCloud.fixture";
import { GesCloudBillingPom } from "../pom/billing.pom";
import { seedMember, seedSubscription } from "../utils/runDatabase";

const MONTHLY_PRICE = 1650;
const ANNUAL_PRICE = 16500;
const SEATS = 5;
const PAID_WITH_CARD: GesCloudSeedSubscription = { plan: "paid", seats: SEATS, cards: 1 };

const rub = (amount: number) => `₽${amount.toLocaleString("en-US")}`;
const subscriptionPayment = (seats: number, period: "month" | "year") =>
	`“Company” subscription, ${seats} seats for a ${period}`;
const seatAdditionPayment = (addedSeats: number) => `“Company” subscription, +${addedSeats} seats`;

const getFreeSeatsLimit = (page: Page): Promise<number> =>
	page.evaluate(async () => {
		const response = await fetch("/enterprise-cloud/organization/billing/subscription");
		const subscription: { seatsInfo: { freeSeatsLimit: number } } = await response.json();
		return subscription.seatsInfo.freeSeatsLimit;
	});

const openBilling = async (member: Member): Promise<GesCloudBillingPom> => {
	await gotoWhenReady(member.page, `${member.organizationUrl}/`);
	const billing = new GesCloudBillingPom(member.page);
	await billing.open();
	return billing;
};

gesCloudTest.describe("GES Cloud organization settings, Billing tab", () => {
	// The organization is shared with the other specs, whose seat limits assume the free plan.
	gesCloudTest.afterEach(async ({ seedAccount }) => {
		await seedSubscription(seedAccount, { plan: "free" });
	});

	gesCloudTest.describe("with more editors than the free plan allows", () => {
		let paidSeats: number;
		let occupiedSeats: number;

		// A paid plan whose editors fit into the free one is shown as moving to it instead of renewing.
		gesCloudTest.beforeEach(async ({ member, disposableMembers, seedAccount }) => {
			await gotoWhenReady(member.page, `${member.organizationUrl}/`);
			const freeSeatsLimit = await getFreeSeatsLimit(member.page);
			paidSeats = freeSeatsLimit + 2;
			occupiedSeats = freeSeatsLimit + 1;
			await seedSubscription(seedAccount, { plan: "paid", seats: paidSeats, cards: 0 });
			for (let index = 0; index < freeSeatsLimit; index++) {
				const email = `billing-${Date.now()}-${index}@example.com`;
				disposableMembers.push(email);
				await seedMember(member.page, seedAccount, { email, editor: true });
			}
		});

		gesCloudTest("shows the next charge from the linked card", async ({ member, seedAccount }) => {
			await seedSubscription(seedAccount, { plan: "paid", seats: paidSeats, cards: 1 });
			const billing = await openBilling(member);

			await expect(billing.dialog.getByText(`${occupiedSeats} of ${paidSeats} seats occupied`)).toBeVisible();
			await expect(
				billing.dialog.getByText(
					new RegExp(`^Next charge on .+ — ${rub(occupiedSeats * MONTHLY_PRICE)} from Visa •••• 4242$`),
				),
			).toBeVisible();
			await expect(billing.dialog.getByText("Visa •••• 4242", { exact: true })).toBeVisible();
		});

		gesCloudTest("asks to link a card when none is linked", async ({ member }) => {
			const billing = await openBilling(member);

			await expect(billing.dialog.getByText("No card linked")).toBeVisible();
			await expect(billing.dialog.getByRole("button", { name: "Link card" })).toBeVisible();
			await expect(
				billing.dialog.getByText(
					new RegExp(
						`^On .+, ${rub(occupiedSeats * MONTHLY_PRICE)} is due\\. Link a card to pay automatically$`,
					),
				),
			).toBeVisible();
		});
	});

	gesCloudTest("cancels the subscription and resumes it", async ({ member, seedAccount }) => {
		await seedSubscription(seedAccount, PAID_WITH_CARD);
		const billing = await openBilling(member);

		await billing.confirmCancel();

		await expect(billing.cancelConfirmation).toBeHidden();
		await expect(billing.dialog.getByText(/^Active until .+, won't renew$/)).toBeVisible();
		await expect(billing.dialog.getByText("Auto-renewal is off")).toBeVisible();
		await expect(billing.seatsInput).toBeHidden();

		await member.page.reload();
		await billing.open();
		await expect(billing.dialog.getByText("Auto-renewal is off")).toBeVisible();

		await billing.resumeButton.click();

		await expect(billing.dialog.getByText("Auto-renewal is off")).toBeHidden();
		await expect(billing.cancelSubscriptionButton).toBeVisible();
		await expect(billing.seatsInput).toBeVisible();
	});

	gesCloudTest("does not cancel the subscription while a payment is pending", async ({ member, seedAccount }) => {
		await seedSubscription(seedAccount, { ...PAID_WITH_CARD, pendingSeatPurchase: true });
		const billing = await openBilling(member);

		await billing.confirmCancel();

		await expect(billing.cancelConfirmation.getByText("Failed to cancel subscription")).toBeVisible();
		await expect(billing.cancelConfirmation.getByText(/^A subscription payment is being processed/)).toBeVisible();
		await billing.cancelConfirmation.getByRole("button", { name: "Keep subscription" }).click();
		await expect(billing.cancelSubscriptionButton).toBeVisible();
	});

	gesCloudTest("quotes the annual plan for the chosen seats", async ({ member, seedAccount }) => {
		await seedSubscription(seedAccount, PAID_WITH_CARD);
		const billing = await openBilling(member);
		const annualHint = (seats: number) =>
			billing.dialog.getByText(
				new RegExp(`^${rub(seats * ANNUAL_PRICE)} per year minus ₽[\\d,.]+ for the rest of the month$`),
			);
		await expect(billing.payButton).toBeDisabled();

		await billing.yearlySwitch.click();

		await expect(annualHint(SEATS)).toBeVisible();
		await expect(billing.payButton).toBeEnabled();

		await billing.seatsInput.fill(String(SEATS + 2));

		await expect(annualHint(SEATS + 2)).toBeVisible();

		await billing.yearlySwitch.click();

		await expect(billing.dialog.getByText(/per year minus/)).toBeHidden();
		await expect(billing.dialog.getByText(/then ₽[\d,]+\/mo\.$/)).toBeVisible();
	});

	gesCloudTest.describe("deleting a card", () => {
		gesCloudTest("cancels the subscription before deleting its only card", async ({ member, seedAccount }) => {
			await seedSubscription(seedAccount, PAID_WITH_CARD);
			const billing = await openBilling(member);

			await billing.deletePaymentMethod("Visa •••• 4242");
			await billing.cancelConfirmation.getByRole("button", { name: "Cancel subscription", exact: true }).click();

			await expect(billing.cancelConfirmation).toBeHidden();
			await expect(billing.dialog.getByText("Auto-renewal is off")).toBeVisible();
			await expect(billing.dialog.getByText("No card linked")).toBeVisible();
		});

		gesCloudTest("keeps the default card while another one is linked", async ({ member, seedAccount }) => {
			await seedSubscription(seedAccount, { ...PAID_WITH_CARD, cards: 2 });
			const billing = await openBilling(member);

			await billing.deletePaymentMethod("Visa •••• 4242");

			await expect(billing.makeAnotherDefaultWarning).toBeVisible();
			await expect(billing.cancelConfirmation).toBeHidden();
			await billing.makeAnotherDefaultWarning.getByRole("button", { name: "Close", exact: true }).click();
			await expect(billing.dialog.getByText("Visa •••• 4242", { exact: true })).toBeVisible();
			await expect(billing.dialog.getByText("Visa •••• 1111", { exact: true })).toBeVisible();
		});
	});

	gesCloudTest.describe("paying through YooKassa", () => {
		gesCloudTest("moves to the paid plan after the first card payment", async ({ member }) => {
			const billing = await openBilling(member);
			const freeSeatsLimit = await getFreeSeatsLimit(member.page);
			await billing.payButton.click();

			const [confirmation] = await Promise.all([
				member.page.context().waitForEvent("page"),
				billing.choosePayer("Individual"),
			]);
			await confirmation.getByRole("button", { name: "Pay", exact: true }).click();
			await expect(confirmation.getByRole("heading", { name: "Payment succeeded" })).toBeVisible();
			await confirmation.close();

			await member.page.reload();
			await billing.open();
			await expect(billing.dialog.getByText("Company", { exact: true })).toBeVisible();
			await expect(billing.dialog.getByText("Your plan")).toBeVisible();
			await expect(billing.dialog.getByText(`1 of ${freeSeatsLimit + 1} seats occupied`)).toBeVisible();
			await expect(billing.dialog.getByText("MasterCard •••• 4444", { exact: true })).toBeVisible();
			await expect(
				billing.dialog.getByText(subscriptionPayment(freeSeatsLimit + 1, "month"), { exact: true }),
			).toBeVisible();
			await expect(billing.dialog.getByText("Succeeded", { exact: true })).toBeVisible();
		});

		gesCloudTest("buys seats from the saved card without leaving the page", async ({ member, seedAccount }) => {
			await seedSubscription(seedAccount, PAID_WITH_CARD);
			const billing = await openBilling(member);

			await billing.seatsInput.fill(String(SEATS + 2));
			await expect(billing.payButton).toBeEnabled();
			await billing.payButton.click();

			await expect(billing.autopayNotice).toBeVisible();
			await expect(billing.dialog.getByText(`1 of ${SEATS + 2} seats occupied`)).toBeVisible();
			await expect(billing.dialog.getByText(seatAdditionPayment(2), { exact: true })).toBeVisible();
			await expect(billing.dialog.getByText("Succeeded", { exact: true })).toBeVisible();
		});

		gesCloudTest("moves to the annual plan with the added seats", async ({ member, seedAccount }) => {
			await seedSubscription(seedAccount, PAID_WITH_CARD);
			const billing = await openBilling(member);

			await billing.yearlySwitch.click();
			await billing.seatsInput.fill(String(SEATS + 2));
			await expect(
				billing.dialog.getByText(new RegExp(`^${rub((SEATS + 2) * ANNUAL_PRICE)} per year minus`)),
			).toBeVisible();
			await billing.payButton.click();

			await expect(billing.autopayNotice).toBeVisible();
			await expect(billing.dialog.getByText(`1 of ${SEATS + 2} seats occupied`)).toBeVisible();
			await expect(billing.yearlySwitch).toBeChecked();
			await expect(billing.yearlySwitch).toBeDisabled();
			await expect(
				billing.dialog.getByText(subscriptionPayment(SEATS + 2, "year"), { exact: true }),
			).toBeVisible();
			await expect(billing.dialog.getByText("Succeeded", { exact: true })).toBeVisible();
		});
	});
});
