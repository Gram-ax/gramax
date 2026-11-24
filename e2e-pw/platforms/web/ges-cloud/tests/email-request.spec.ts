import { expect } from "@playwright/test";
import { gesCloudTest } from "../fixtures/gesCloud.fixture";
import type { GesCloudSignInPom } from "../pom/signIn.pom";
import { answerCodeSent, holdNextRequest, SEND_CODE_URL } from "../utils/emailCodeApi";
import { mailCountFor, waitForSignInCode } from "../utils/mailpit";
import { shiftEmailCodes } from "../utils/runDatabase";

const RESEND_INTERVAL_SECONDS = 30;
const SENDS_BEFORE_RESEND_INTERVAL = 3;
const SENDS_BEFORE_BLOCK = 4;

gesCloudTest.describe("GES Cloud sign-in: the email form", () => {
	const sendCodesWithoutWait = async (signIn: GesCloudSignInPom, email: string) => {
		await signIn.requestCode(email);
		for (let sent = 1; sent < SENDS_BEFORE_RESEND_INTERVAL; sent++) {
			await signIn.backButton.click();
			await signIn.getCodeButton.click();
			await expect(signIn.checkEmailHeading).toBeVisible();
		}
	};

	gesCloudTest("goes back to the sign-in methods", async ({ signIn }) => {
		await signIn.openEmailForm();
		await signIn.backButton.click();

		await expect(signIn.continueWithEmailButton).toBeVisible();
		await expect(signIn.emailInput).toBeHidden();
	});

	for (const invalidEmail of ["abc", "a@b"]) {
		gesCloudTest(`rejects "${invalidEmail}" without asking the server`, async ({ page, signIn }) => {
			const sends: string[] = [];
			page.on("request", (req) => {
				if (req.url().endsWith("/enterprise-cloud/sso/email/send")) sends.push(req.url());
			});

			await signIn.openEmailForm();
			await signIn.emailInput.fill(invalidEmail);
			await signIn.getCodeButton.click();

			await expect(signIn.message("Check the email address")).toBeVisible();
			await expect(signIn.emailInput).toHaveAttribute("aria-invalid", "true");
			expect(sends).toEqual([]);
		});
	}

	gesCloudTest("clears the error once the email is edited", async ({ signIn }) => {
		await signIn.openEmailForm();
		await signIn.emailInput.fill("abc");
		await signIn.getCodeButton.click();
		await expect(signIn.message("Check the email address")).toBeVisible();

		await signIn.emailInput.pressSequentially("@");

		await expect(signIn.message("Check the email address")).toBeHidden();
	});

	gesCloudTest("trims the spaces around the email", async ({ signIn, email }) => {
		await signIn.requestCode(`  ${email}  `);

		await expect(signIn.message(email)).toBeVisible();
		expect(await waitForSignInCode(email)).toMatch(/^\d{6}$/);
	});

	gesCloudTest("sends the first three codes to the same email without a wait", async ({ signIn, email }) => {
		await sendCodesWithoutWait(signIn, email);

		expect(await waitForSignInCode(email, SENDS_BEFORE_RESEND_INTERVAL)).toMatch(/^\d{6}$/);
	});

	gesCloudTest("holds the fourth code to the same email during the cooldown", async ({ signIn, email }) => {
		await sendCodesWithoutWait(signIn, email);
		await signIn.backButton.click();
		await expect(signIn.emailInput).toHaveValue(email);

		await signIn.getCodeButton.click();

		await expect(signIn.message("A code was recently sent to this address")).toBeVisible();
		await expect(signIn.countdownButton("Retry in")).toBeDisabled();
		await expect(signIn.countdownButton("Retry in")).toHaveText(/^Retry in 0:[0-3]\d$/);
	});

	gesCloudTest("sends a code to another email right away during the cooldown", async ({ signIn, email }) => {
		const otherEmail = `other-${email}`;
		await sendCodesWithoutWait(signIn, email);
		await signIn.backButton.click();
		await signIn.getCodeButton.click();
		await expect(signIn.countdownButton("Retry in")).toBeDisabled();

		await signIn.emailInput.fill(otherEmail);

		await expect(signIn.message("A code was recently sent to this address")).toBeHidden();
		await signIn.getCodeButton.click();
		await expect(signIn.checkEmailHeading).toBeVisible();
		await expect(signIn.message(otherEmail)).toBeVisible();
		expect(await waitForSignInCode(otherEmail)).toMatch(/^\d{6}$/);
	});

	gesCloudTest("blocks the email for 15 minutes after four codes", async ({ page, signIn, email }) => {
		const sendLimitMessage = signIn.message("Too many code requests for this address. Please try again later");
		await signIn.requestCode(email);
		for (let sent = 1; sent < SENDS_BEFORE_BLOCK; sent++) {
			await signIn.backButton.click();
			await shiftEmailCodes(email, RESEND_INTERVAL_SECONDS + 1);
			await signIn.getCodeButton.click();
			await expect(signIn.checkEmailHeading).toBeVisible();
		}
		await waitForSignInCode(email, SENDS_BEFORE_BLOCK);
		await expect(sendLimitMessage).toBeHidden();

		await page.getByRole("button", { name: "Resend code", exact: true }).click();

		await expect(sendLimitMessage).toBeVisible();
		await expect(signIn.countdownButton("Resend in")).toHaveText(/^Resend in 1[45]:\d{2}$/);
		await expect(signIn.countdownButton("Resend in")).toBeDisabled();
		expect(await mailCountFor(email)).toBe(SENDS_BEFORE_BLOCK);

		await signIn.backButton.click();
		await shiftEmailCodes(email, RESEND_INTERVAL_SECONDS + 1);
		await signIn.getCodeButton.click();

		await expect(sendLimitMessage).toBeVisible();
		await expect(signIn.message("A code was recently sent to this address")).toBeHidden();
		await expect(signIn.countdownButton("Retry in")).toHaveText(/^Retry in 1[34]:\d{2}$/);
		await expect(signIn.countdownButton("Retry in")).toBeDisabled();
	});

	gesCloudTest.describe("when the server answers in place of GES Cloud", () => {
		gesCloudTest("offers to try again when the code is not sent", async ({ page, signIn, email }) => {
			await page.route(SEND_CODE_URL, (route) => route.abort("failed"), { times: 1 });
			await signIn.openEmailForm();
			await signIn.emailInput.fill(email);
			await signIn.getCodeButton.click();

			await expect(signIn.message("Couldn't send the code. Check your connection and try again")).toBeVisible();
			await page.getByRole("button", { name: "Try again" }).click();

			await expect(signIn.checkEmailHeading).toBeVisible();
		});

		gesCloudTest("tells the service is busy", async ({ page, signIn, email }) => {
			await page.route(SEND_CODE_URL, (route) =>
				route.fulfill({ status: 429, json: { scope: "service", retryAfterSeconds: 42 } }),
			);
			await signIn.openEmailForm();
			await signIn.emailInput.fill(email);
			await signIn.getCodeButton.click();

			await expect(signIn.message("Too many sign-in requests right now. Please try again later")).toBeVisible();
			await expect(signIn.countdownButton("Retry in")).toBeDisabled();
			await expect(signIn.countdownButton("Retry in")).toHaveText(/^Retry in 0:4\d$/);
		});

		gesCloudTest("locks the form while the code is being sent", async ({ page, signIn, email }) => {
			await answerCodeSent(page);
			const held = await holdNextRequest(page, SEND_CODE_URL);
			await signIn.openEmailForm();
			await signIn.emailInput.fill(email);
			await signIn.getCodeButton.click();

			const route = await held.route;
			await expect(signIn.message("Sending the code")).toBeVisible();
			await expect(signIn.emailInput).toBeDisabled();

			await route.fallback();
			await expect(signIn.checkEmailHeading).toBeVisible();
		});
	});
});
