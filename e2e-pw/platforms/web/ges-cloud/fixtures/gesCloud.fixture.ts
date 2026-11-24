import { type BrowserContext, expect, type Page, type Response, test } from "@playwright/test";
import { GES_CLOUD_SIGN_UP } from "@utils/budgets";
import { gotoWhenReady } from "@utils/navigation";
import { expectToolsState } from "@web/enterprise/utils/toolsApp";
import { withFileLock } from "@web/enterprise/utils/toolsRepoLock";
import CatalogPage from "@web/pom/catalog.page";
import { HomePage } from "@web/pom/home.page";
import { GesCloudSignInPom } from "../pom/signIn.pom";
import { waitForSignInCode } from "../utils/mailpit";

const ORGANIZATION_HOST = /^(?<organizationId>[a-z0-9-]+)\.gramax\.com$/;
const APP_HOST = "app.gramax.com";
// Each sign-up creates the organization's groups, token and tools project on the external GitLab. Run side by side,
// they slowed it past the 30 seconds the code screen waits for an answer.
const SIGN_UP_LOCK = "ges-cloud-sign-up";
// A worker waits for every other worker's sign-up before its own.
const MEMBER_SIGN_UP_TIMEOUT = 300_000;

export type SignedUpUser = { email: string; organizationId: string };

export type Member = SignedUpUser & { page: Page; organizationUrl: string };

export type LocalCatalog = { name: string; catalogPage: CatalogPage };

export interface GesCloudTestFixture {
	/** An address nobody has signed in with: every test gets its own. */
	email: string;
	/** The sign-in of the app page, opened as a signed-out visitor opens it: with the sign-in methods on it. */
	signIn: GesCloudSignInPom;
	/** Signs a new user up by email from the app page and waits for the redirect into their new organization. */
	signUp: (email?: string) => Promise<SignedUpUser>;
	/**
	 * Submits the last code of a new user's sign-up, waits for the redirect into the organization it creates and for
	 * the browser to set up its workspace.
	 */
	enterNewOrganization: (submitCode: () => Promise<void>) => Promise<string>;
	/** Waits for the redirect into the organization of a user who already has one. */
	enterOrganization: () => Promise<string>;
	/** The home page of the worker's member, opened afresh for the test. */
	homePage: HomePage;
	/** Creates a local catalog from the member's home page and opens it. */
	createCatalog: () => Promise<LocalCatalog>;
}

export interface GesCloudWorkerFixture {
	/**
	 * A user signed up once per worker, in a browser the worker's tests share: what one test creates in the
	 * organization stays there for the next.
	 */
	member: Member;
}

// "untitled", then "untitled-2" and on as the worker's catalogs pile up.
const NEW_CATALOG_PATH = /^\/-\/-\/-\/-\/(?<name>untitled[\w-]*)/;

const organizationIdOf = (url: URL): string | undefined =>
	url.hostname === APP_HOST ? undefined : ORGANIZATION_HOST.exec(url.hostname)?.groups?.organizationId;

const newUserEmail = (workerIndex: number) =>
	`e2e-${Date.now()}-${workerIndex}-${Math.random().toString(36).slice(2, 8)}@example.com`;

const skipFirstVisitPrompts = (context: BrowserContext | Page) =>
	context.addInitScript(() => {
		window.localStorage.setItem("NO_DESKTOP", "1");
		window.localStorage.setItem("NO_PRINT", "1");
	});

const waitForOrganization = async (page: Page): Promise<string> => {
	await page.waitForURL((url) => organizationIdOf(url) !== undefined, { timeout: GES_CLOUD_SIGN_UP });
	return organizationIdOf(new URL(page.url()));
};

const isUserSettings = (response: Response) =>
	new URL(response.url()).pathname === "/enterprise-cloud/sso/get-user-settings";

// The first load of a new organization fetches the user's settings behind a loading modal, sets the workspace up and,
// when the settings name a tools repository, clones it in the background. Until then the modal covers the page, and
// the clone, finishing, disturbs whatever the test is doing.
const enterNewOrganization = async (page: Page, submitCode: () => Promise<void>): Promise<string> => {
	const [organizationId, settings] = await withFileLock(SIGN_UP_LOCK, () =>
		Promise.all([
			submitCode().then(() => waitForOrganization(page)),
			page.waitForResponse(isUserSettings, { timeout: GES_CLOUD_SIGN_UP }),
		]),
	);
	const { toolsRepository } = (await settings.json()) as { toolsRepository?: string };

	await expect(page.getByRole("dialog")).toHaveCount(0, { timeout: GES_CLOUD_SIGN_UP });
	if (toolsRepository) await expectToolsState(page, { status: "ready" }, GES_CLOUD_SIGN_UP);
	return organizationId;
};

const signUpOn = async (page: Page, email: string): Promise<SignedUpUser> => {
	await gotoWhenReady(page, "/");
	const signIn = new GesCloudSignInPom(page);
	await signIn.requestCode(email);
	const code = await waitForSignInCode(email);
	return { email, organizationId: await enterNewOrganization(page, () => signIn.enterCode(code)) };
};

export const gesCloudTest = test.extend<GesCloudTestFixture, GesCloudWorkerFixture>({
	page: async ({ page }, use) => {
		await skipFirstVisitPrompts(page);
		await use(page);
	},

	// biome-ignore lint/correctness/noEmptyPattern: Playwright requires the destructuring form
	email: async ({}, use, testInfo) => {
		await use(newUserEmail(testInfo.workerIndex));
	},

	signIn: async ({ page }, use) => {
		await gotoWhenReady(page, "/");
		await use(new GesCloudSignInPom(page));
	},

	enterNewOrganization: async ({ page }, use) => {
		await use((submitCode) => enterNewOrganization(page, submitCode));
	},

	enterOrganization: async ({ page }, use) => {
		await use(() => waitForOrganization(page));
	},

	signUp: async ({ page }, use, testInfo) => {
		await use((email = newUserEmail(testInfo.workerIndex)) => signUpOn(page, email));
	},

	member: [
		async ({ browser }, use, workerInfo) => {
			const { baseURL, locale, ignoreHTTPSErrors } = workerInfo.project.use;
			const context = await browser.newContext({ baseURL, locale, ignoreHTTPSErrors });
			await skipFirstVisitPrompts(context);
			const page = await context.newPage();

			const user = await signUpOn(page, newUserEmail(workerInfo.workerIndex));
			await use({ ...user, page, organizationUrl: `https://${user.organizationId}.gramax.com` });
			await context.close();
		},
		{ scope: "worker", timeout: MEMBER_SIGN_UP_TIMEOUT },
	],

	homePage: async ({ member }, use) => {
		await gotoWhenReady(member.page, `${member.organizationUrl}/`);
		await use(new HomePage(member.page, member.organizationUrl));
	},

	createCatalog: async ({ member }, use) => {
		await use(async () => {
			await gotoWhenReady(member.page, `${member.organizationUrl}/`);
			const addCatalog = await new HomePage(member.page, member.organizationUrl).topBar.getAddCatalog();
			await addCatalog.open();
			await (await addCatalog.findItemByTitle("Create new catalog")).click();

			await member.page.waitForURL((url) => NEW_CATALOG_PATH.test(url.pathname));
			const name = NEW_CATALOG_PATH.exec(new URL(member.page.url()).pathname).groups.name;
			return { name, catalogPage: new CatalogPage(member.page, member.organizationUrl) };
		});
	},
});
