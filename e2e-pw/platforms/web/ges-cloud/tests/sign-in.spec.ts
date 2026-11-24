import { expect } from "@playwright/test";
import { gotoWhenReady } from "@utils/navigation";
import { gesCloudTest } from "../fixtures/gesCloud.fixture";
import { GesCloudSignInPom } from "../pom/signIn.pom";
import { shiftEmailCodes } from "../utils/runDatabase";

const RESEND_INTERVAL_SECONDS = 60;

gesCloudTest.describe("GES Cloud email sign-in", () => {
	gesCloudTest("signs a new user up into an organization of their own", async ({ page, signIn, signUp }) => {
		const { email } = await signUp();

		await expect(signIn.continueWithEmailButton).toHaveCount(0);
		// From the page itself: the browser resolves *.gramax.com to the local stand, Node would not.
		const session = await page.evaluate(async () => {
			const res = await fetch("/enterprise-cloud/sso/get-user", { credentials: "include" });
			return { status: res.status, body: await res.json() };
		});
		expect(session.status).toBe(200);
		expect(session.body.info.mail).toBe(email);
	});

	const returningEmails = [
		{ title: "with the same email", typed: (email: string) => email },
		{ title: "with the email in another case", typed: (email: string) => email.toUpperCase() },
	];
	for (const { title, typed } of returningEmails) {
		gesCloudTest(
			`brings a returning user back to their organization ${title}`,
			async ({ page, signUp, enterOrganization }) => {
				const { email, organizationId } = await signUp();
				await page.context().clearCookies();
				// GES holds a second code to the same email for a minute.
				await shiftEmailCodes(email, RESEND_INTERVAL_SECONDS + 1);

				await gotoWhenReady(page, "/");
				await new GesCloudSignInPom(page).signInWithEmail(typed(email));

				expect(await enterOrganization()).toBe(organizationId);
			},
		);
	}
});
