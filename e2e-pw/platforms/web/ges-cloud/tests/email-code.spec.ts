import { expect } from "@playwright/test";
import { gotoWhenReady } from "@utils/navigation";
import { gesCloudTest } from "../fixtures/gesCloud.fixture";
import {
	answerCodeSent,
	holdNextRequest,
	SEND_CODE_URL,
	VERIFY_CODE_URL,
	waitForVerify,
	wrongCode,
} from "../utils/emailCodeApi";
import { waitForSignInCode } from "../utils/mailpit";
import { shiftEmailCodes } from "../utils/runDatabase";

const MAX_ATTEMPTS = 5;
const CODE_TTL_SECONDS = 5 * 60;
const RESEND_INTERVAL_SECONDS = 60;

gesCloudTest.describe("GES Cloud sign-in: the code screen", () => {
	gesCloudTest("says where the code went and holds the resend", async ({ page, signIn, email }) => {
		await signIn.requestCode(email);

		await expect(page.getByText("We sent a 6-digit code to")).toBeVisible();
		await expect(signIn.message(email)).toBeVisible();
		await expect(signIn.countdownButton("Resend in")).toBeDisabled();
		await expect(signIn.message("Didn't get the email? Check your spam folder")).toBeVisible();
	});

	gesCloudTest("goes back to the email form with the email kept", async ({ signIn, email }) => {
		await signIn.requestCode(email);
		await signIn.changeEmailButton.click();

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

	gesCloudTest("signs in with the right code after a wrong one", async ({ signIn, email, enterNewOrganization }) => {
		await signIn.requestCode(email);
		const code = await waitForSignInCode(email);
		await signIn.enterCode(wrongCode(code));
		await expect(signIn.message(`Wrong code. Attempts left: ${MAX_ATTEMPTS - 1}`)).toBeVisible();

		expect(await enterNewOrganization(() => signIn.enterCode(code))).toBeTruthy();
	});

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

	gesCloudTest("refuses a code past its five minutes", async ({ page, signIn, email }) => {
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
		"sends a new code once the minute has passed and drops the old one",
		async ({ page, signIn, email, enterNewOrganization }) => {
			// The countdown on the screen runs on the browser's clock: it is moved along with the server's.
			await page.clock.install();
			await gotoWhenReady(page, "/");
			await signIn.requestCode(email);
			const oldCode = await waitForSignInCode(email);

			await shiftEmailCodes(email, RESEND_INTERVAL_SECONDS + 1);
			await page.clock.runFor((RESEND_INTERVAL_SECONDS + 1) * 1000);
			await page.getByRole("button", { name: "Resend code", exact: true }).click();
			const newCode = await waitForSignInCode(email, 2);
			await expect(signIn.countdownButton("Resend in")).toBeDisabled();

			await signIn.enterCode(oldCode);
			await expect(signIn.message(`Wrong code. Attempts left: ${MAX_ATTEMPTS - 1}`)).toBeVisible();

			expect(await enterNewOrganization(() => signIn.enterCode(newCode))).toBeTruthy();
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
