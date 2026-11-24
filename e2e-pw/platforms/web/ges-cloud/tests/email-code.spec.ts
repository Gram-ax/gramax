import { expect } from "@playwright/test";
import { gesCloudTest } from "../fixtures/gesCloud.fixture";
import {
	answerCodeSent,
	holdNextRequest,
	SEND_CODE_URL,
	VERIFY_CODE_URL,
	waitForVerify,
	wrongCode,
} from "../utils/emailCodeApi";
import { mailCountFor, waitForSignInCode } from "../utils/mailpit";
import { shiftEmailCodes } from "../utils/runDatabase";

const MAX_ATTEMPTS = 5;
const CODE_TTL_SECONDS = 10 * 60;
const EMAIL_BLOCK_SECONDS = 15 * 60;

gesCloudTest.describe("GES Cloud sign-in: the code screen", () => {
	gesCloudTest("says where the code went and offers the resend right away", async ({ page, signIn, email }) => {
		await signIn.requestCode(email);

		await expect(page.getByText("We sent a 6-digit code to")).toBeVisible();
		await expect(signIn.message(email)).toBeVisible();
		await expect(page.getByRole("button", { name: "Resend code", exact: true })).toBeEnabled();
		await expect(signIn.message("Didn't get the email? Check your spam folder")).toBeVisible();
	});

	gesCloudTest("goes back to the email form with the email kept", async ({ signIn, email }) => {
		await signIn.requestCode(email);
		await signIn.backButton.click();

		await expect(signIn.emailInput).toHaveValue(email);
		await expect(signIn.checkEmailHeading).toBeHidden();
	});

	gesCloudTest("counts the attempts left on a wrong code", async ({ page, signIn, email }) => {
		await signIn.requestCode(email);
		const code = await waitForSignInCode(email);

		const verified = waitForVerify(page);
		await signIn.enterCode(wrongCode(code));
		expect((await verified).status()).toBe(401);

		await expect(signIn.message(`Wrong code. Attempts left: ${MAX_ATTEMPTS - 1}`)).toBeVisible();
		await expect(signIn.codeInput).toHaveValue("");
		await expect(signIn.codeInput).toBeEnabled();
	});

	gesCloudTest(
		"signs in with the right code after a wrong one",
		async ({ signIn, seedAccount: { email, organizationId }, enterOrganization }) => {
			await shiftEmailCodes(email, EMAIL_BLOCK_SECONDS + 1);
			const mailCount = await mailCountFor(email);
			await signIn.requestCode(email);
			const code = await waitForSignInCode(email, mailCount + 1);
			await signIn.enterCode(wrongCode(code));
			await expect(signIn.message(`Wrong code. Attempts left: ${MAX_ATTEMPTS - 1}`)).toBeVisible();

			await signIn.enterCode(code);
			expect(await enterOrganization()).toBe(organizationId);
		},
	);

	gesCloudTest("gives the code up after the last wrong attempt", async ({ page, signIn, email }) => {
		await signIn.requestCode(email);
		const code = await waitForSignInCode(email);

		for (let attemptsLeft = MAX_ATTEMPTS - 1; attemptsLeft > 0; attemptsLeft--) {
			await signIn.enterCode(wrongCode(code));
			await expect(signIn.message(`Wrong code. Attempts left: ${attemptsLeft}`)).toBeVisible();
		}
		await signIn.enterCode(wrongCode(code));

		await expect(signIn.message("This code is no longer valid")).toBeVisible();
		await expect(page.getByRole("button", { name: /^Send a new code/ })).toBeVisible();

		const verified = waitForVerify(page);
		await signIn.enterCode(code);
		expect((await verified).status()).toBe(401);
		await expect(signIn.message("This code is no longer valid")).toBeVisible();
		expect(new URL(page.url()).hostname).toBe("app.gramax.com");
	});

	gesCloudTest(
		"accepts a code until its ten minutes run out",
		async ({ signIn, seedAccount: { email, organizationId }, enterOrganization }) => {
			await shiftEmailCodes(email, EMAIL_BLOCK_SECONDS + 1);
			const mailCount = await mailCountFor(email);
			await signIn.requestCode(email);
			const code = await waitForSignInCode(email, mailCount + 1);
			await shiftEmailCodes(email, CODE_TTL_SECONDS - 60);

			await signIn.enterCode(code);

			expect(await enterOrganization()).toBe(organizationId);
		},
	);

	gesCloudTest("refuses a code past its ten minutes", async ({ page, signIn, email }) => {
		await signIn.requestCode(email);
		const code = await waitForSignInCode(email);
		await shiftEmailCodes(email, CODE_TTL_SECONDS + 1);

		const verified = waitForVerify(page);
		await signIn.enterCode(code);

		expect((await verified).status()).toBe(401);
		await expect(signIn.message("This code is no longer valid")).toBeVisible();
		expect(new URL(page.url()).hostname).toBe("app.gramax.com");
	});

	gesCloudTest(
		"sends a new code right away and drops the old one",
		async ({ page, signIn, seedAccount: { email, organizationId }, enterOrganization }) => {
			await shiftEmailCodes(email, EMAIL_BLOCK_SECONDS + 1);
			const mailCount = await mailCountFor(email);
			await signIn.requestCode(email);
			const oldCode = await waitForSignInCode(email, mailCount + 1);

			await page.getByRole("button", { name: "Resend code", exact: true }).click();
			const newCode = await waitForSignInCode(email, mailCount + 2);

			await signIn.enterCode(oldCode);
			await expect(signIn.message(`Wrong code. Attempts left: ${MAX_ATTEMPTS - 1}`)).toBeVisible();

			await signIn.enterCode(newCode);
			expect(await enterOrganization()).toBe(organizationId);
		},
	);

	gesCloudTest("takes only the digits of a pasted code", async ({ page, signIn, email }) => {
		await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
		await signIn.requestCode(email);
		const digits = wrongCode(await waitForSignInCode(email));
		const pasted = ` ${digits.slice(0, 3)} - ${digits.slice(3)} `;
		await page.evaluate((text) => navigator.clipboard.writeText(text), pasted);

		const verify = page.waitForRequest((req) => req.url().endsWith("/enterprise-cloud/sso/email/verify"));
		await signIn.codeInput.focus();
		await page.keyboard.press("ControlOrMeta+V");

		expect((await verify).postDataJSON().code).toBe(digits);
		await expect(signIn.message(`Wrong code. Attempts left: ${MAX_ATTEMPTS - 1}`)).toBeVisible();
	});

	gesCloudTest.describe("when the server answers in place of GES Cloud", () => {
		gesCloudTest.beforeEach(async ({ page, signIn, email }) => {
			await answerCodeSent(page);
			await signIn.requestCode(email);
		});

		gesCloudTest("tells the new code was not sent", async ({ page, signIn }) => {
			await page.route(SEND_CODE_URL, (route) => route.abort("failed"), { times: 1 });

			await page.getByRole("button", { name: "Resend code" }).click();

			await expect(signIn.message("Couldn't send the code. Check your connection and try again")).toBeVisible();
			await expect(signIn.codeInput).toBeEnabled();
		});

		gesCloudTest("asks for a new code when the check fails", async ({ page, signIn }) => {
			await page.route(VERIFY_CODE_URL, (route) => route.fulfill({ status: 500, json: {} }));

			await signIn.enterCode("123456");

			await expect(signIn.message("Couldn't check the code. Request a new one")).toBeVisible();
			await expect(page.getByRole("button", { name: "Send a new code", exact: true })).toBeEnabled();
		});

		gesCloudTest("locks the code while it is being checked", async ({ page, signIn }) => {
			const held = await holdNextRequest(page, VERIFY_CODE_URL);
			await signIn.enterCode("123456");

			const route = await held.route;
			await expect(signIn.message("Checking the code")).toBeVisible();
			await expect(signIn.codeInput).toBeDisabled();
			await expect(signIn.message("Didn't get the email? Check your spam folder")).toBeVisible();

			await route.fulfill({ status: 401, json: { reason: "invalid", attemptsLeft: 2 } });
			await expect(signIn.message("Wrong code. Attempts left: 2")).toBeVisible();
			await expect(signIn.codeInput).toBeEnabled();
		});

		gesCloudTest("starts over when the sign-in cannot finish", async ({ page, signIn, email }) => {
			// An address the browser cannot go to: the redirect after a verified code fails.
			await page.route(VERIFY_CODE_URL, (route) => route.fulfill({ json: { redirectUrl: "http://[" } }));

			await signIn.enterCode("123456");

			await expect(signIn.message("Couldn't finish signing in. Start over")).toBeVisible();
			await expect(signIn.codeInput).toBeDisabled();
			await page.getByRole("button", { name: "Start over" }).click();
			await expect(signIn.emailInput).toHaveValue(email);
		});
	});
});
