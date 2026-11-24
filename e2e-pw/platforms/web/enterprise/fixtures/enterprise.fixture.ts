import type { Page } from "@playwright/test";
import "@utils/async";
import { gotoWhenReady } from "@utils/navigation";
import { baseTest } from "@web/fixtures/base.fixture";
import EnterpriseCreds, { type EnterpriseRole } from "../pom/enterprise.pom";
import { SsoPom } from "../pom/sso.pom";

export interface EnterpriseWorkerFixture {
	creds: EnterpriseCreds;
	sso: SsoPom;
	/** Who the worker's page is signed in as; `undefined` leaves it signed out, for specs about sign-in itself. */
	role: EnterpriseRole | undefined;
	signedIn: { role: EnterpriseRole | undefined };
}

export type FreshSession = { page: Page; sso: SsoPom; signIn: () => Promise<void> };

export interface EnterpriseTestFixture {
	session: EnterpriseRole | undefined;
	/**
	 * A browser that has never opened the workspace, on the start page and signed out — for what a
	 * person sees on the very first load. Closed with the test.
	 */
	newSession: (role: EnterpriseRole) => Promise<FreshSession>;
}

export const enterpriseTest = baseTest.extend<EnterpriseTestFixture, EnterpriseWorkerFixture>({
	// The browser context lives as long as the worker, and so does what the sign-in leaves in it: the
	// GES session, the enterprise workspace, its catalogs. Signing in once per worker keeps every
	// spec off the sign-in round trip.
	isolated: [false, { scope: "worker" }],
	role: [undefined, { option: true, scope: "worker" }],

	creds: [
		// biome-ignore lint/correctness/noEmptyPattern: Playwright requires the destructuring form
		async ({}, use) => {
			await use(new EnterpriseCreds());
		},
		{ scope: "worker" },
	],

	sso: [
		async ({ sharedPage }, use) => {
			await use(new SsoPom(sharedPage));
		},
		{ scope: "worker" },
	],

	signedIn: [
		// biome-ignore lint/correctness/noEmptyPattern: Playwright requires the destructuring form
		async ({}, use) => {
			await use({ role: undefined });
		},
		{ scope: "worker" },
	],

	// Test-scoped on purpose: a worker fixture opening the page runs before Playwright hands the
	// context its `baseURL`, and the first navigation to "/" fails as an invalid URL.
	session: [
		async ({ role, creds, sso, signedIn }, use) => {
			if (role && signedIn.role !== role) {
				await sso.signIn(creds.forRole(role));
				signedIn.role = role;
			}
			await use(role);
		},
		{ auto: true },
	],

	newSession: async ({ browser, baseURL, creds }, use) => {
		const contexts: Awaited<ReturnType<typeof browser.newContext>>[] = [];
		await use(async (role) => {
			const context = await browser.newContext({ baseURL, locale: "en-US", ignoreHTTPSErrors: true });
			contexts.push(context);
			await context.addInitScript(() => {
				window.localStorage.setItem("NO_DESKTOP", "1");
				window.localStorage.setItem("NO_PRINT", "1");
				window.localStorage.setItem("gx-timing-tooltipDelayMs", "0");
				window.localStorage.setItem("gx-timing-tooltipLongDelayMs", "0");
			});
			const page = await context.newPage();
			await gotoWhenReady(page, "/");
			const sso = new SsoPom(page);
			return { page, sso, signIn: () => sso.signIn(creds.forRole(role)) };
		});
		for (const context of contexts) await context.close();
	},
});
