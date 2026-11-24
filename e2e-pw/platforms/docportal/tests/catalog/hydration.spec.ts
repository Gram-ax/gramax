import { createDefaultCredentials, loginViaApi, waitForHydration } from "@docportal/utils";
import { expect, type Page, test } from "@playwright/test";
import { env } from "@utils/utils";

/**
 * A DocPortal page arrives rendered by the server, and the browser takes that markup over. When the
 * browser renders something else, React discards the server's markup, renders the whole page again,
 * and reports it as an uncaught error: "Hydration failed…".
 */

const catalog = env("GX_E2E_GIT_TEST_REPO");

const pages = [
	{ name: "home page", path: "/" },
	{ name: "catalog", path: `/${catalog}` },
	{ name: "article with a code block", path: `/${catalog}/content/block-nodes/code` },
	{ name: "article with inline markdown", path: `/${catalog}/terms` },
	{ name: "article with an OpenAPI block", path: `/${catalog}/export` },
];

const collectPageErrors = (page: Page) => {
	const errors: string[] = [];
	page.on("pageerror", (error) => errors.push(error.message));
	return errors;
};

type PageData = { context: { isLogged: boolean } };
type PageWindow = {
	initialData?: { data: PageData };
	// biome-ignore lint/style/useNamingConvention: Next's own global
	__NEXT_DATA__?: { props: { pageProps: PageData } };
};

// The spec runs against apps/docportal and apps/next, which hand the page over each in its own way.
const isSignedIn = (page: Page) =>
	page.evaluate(() => {
		const { initialData, __NEXT_DATA__ } = window as unknown as PageWindow;
		return (initialData?.data ?? __NEXT_DATA__?.props.pageProps)?.context.isLogged;
	});

for (const signedIn of [false, true]) {
	test.describe(`DocPortal hydration, ${signedIn ? "signed in" : "anonymous"}`, () => {
		test.beforeEach(async ({ page, baseURL }) => {
			if (signedIn) await loginViaApi(page, createDefaultCredentials(), baseURL ?? "");
		});

		for (const { name, path } of pages) {
			test(`${name} keeps the server's markup`, async ({ page }) => {
				const errors = collectPageErrors(page);

				await page.goto(path, { waitUntil: "domcontentloaded" });
				await waitForHydration(page);

				expect(await isSignedIn(page)).toBe(signedIn);
				expect(errors).toEqual([]);
			});
		}
	});
}
