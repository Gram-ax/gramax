import BasePage from "@docportal/pom/base.page";
import {
	type AuthCredentials,
	createDefaultCredentials,
	loginViaApi,
	type SourceData,
	setStorageViaApi,
} from "@docportal/utils";
import type GitSourceData from "@gramax/core/extensions/git/core/model/GitSourceData.schema";
import { type BrowserContext, type Page, test } from "@playwright/test";
import "@utils/async";
import { gotoWhenReady } from "@utils/navigation";
import { getSourceDataFromEnv } from "@utils/source";

export interface WorkerBaseFixture {
	startUrl: string;
	sharedContext: BrowserContext;
	sharedPage: Page;
	basePage: BasePage;
	isolated?: boolean;
	source?: "env" | GitSourceData | SourceData;
	user?: "env" | AuthCredentials;
}

export type TestBaseFixture = {
	reset: null;
};

export const baseTest = test.extend<TestBaseFixture, WorkerBaseFixture>({
	startUrl: ["/", { option: true, scope: "worker" }],
	isolated: [true, { option: true, scope: "worker" }],
	source: [undefined, { option: true, scope: "worker" }],
	user: [undefined, { option: true, scope: "worker" }],

	sharedContext: [
		async ({ browser }, use) => {
			const context = await browser.newContext();
			await use(context);
			await context.close();
		},
		{ scope: "worker" },
	],

	sharedPage: [
		async ({ sharedContext, startUrl, source, user }, use, workerInfo) => {
			const page = await sharedContext.newPage();
			const baseURL = workerInfo.project.use.baseURL || "http://localhost:6003";

			await preparePage({ page, source, user, baseURL });

			await gotoWhenReady(page, startUrl);

			await use(page);

			await page.close();
		},
		{ scope: "worker" },
	],

	basePage: [
		// Базовый URL — origin, а не startUrl: второй аргумент BasePage складывается с путём в
		// goto(), и со startUrl="/" любой переход давал "//". Из-за этого goto здесь никогда не
		// работал, и спеки ходили сырым page.goto в обход готовности.
		async ({ sharedPage }, use, workerInfo) => {
			const baseURL = workerInfo.project.use.baseURL || "http://localhost:6003";
			await use(new BasePage(sharedPage, baseURL));
		},
		{ scope: "worker" },
	],

	reset: [
		async ({ sharedPage, basePage, startUrl, isolated }, use) => {
			if (!isolated) {
				await gotoWhenReady(sharedPage, startUrl);
				await basePage.waitForLoad();
				await use(null);
				return;
			}

			// The page is left as the previous test left it, and a loader it never finishes would eat the whole test
			// timeout in this setup: one reload clears it, a page that still does not load fails on the full budget.
			await basePage.waitForLoad(20_000).catch(async () => {
				await sharedPage.reload();
				await basePage.waitForLoad();
			});
			await use(null);
		},
		{ auto: true },
	],
});

interface PreparePageOptions {
	page: Page;
	source?: "env" | GitSourceData | SourceData;
	user?: "env" | AuthCredentials;
	baseURL: string;
}

const preparePage = async ({ page, source, user, baseURL }: PreparePageOptions): Promise<void> => {
	if (user) {
		const credentials = user === "env" ? createDefaultCredentials() : user;
		await loginViaApi(page, credentials, baseURL);
	}

	if (source) {
		const sourceData = source === "env" ? getSourceDataFromEnv() : source;
		await setStorageViaApi(page, sourceData, baseURL);
	}
};
