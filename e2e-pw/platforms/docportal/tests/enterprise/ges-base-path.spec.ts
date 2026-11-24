import { expect, type Page, test } from "@playwright/test";
import { SSO_LOGIN } from "@utils/budgets";
import { env } from "@utils/utils";
import { type DocportalServer, startDocportal } from "./docportalServer";

/**
 * A DocPortal on the GES stand that lives under `BASE_PATH`: signing in and out has to bring the reader back to
 * the portal, and the API answers what the other platforms answer.
 */

const BASE = "/docs";
const CATALOG = "e2e-docportal-base-path";
const ARTICLE = `${BASE}/${CATALOG}/host`;

const tree = {
	[CATALOG]: {
		".doc-root.yaml": "title: E2E DocPortal base path\nsyntax: xml\n",
		"host.md": "---\ntitle: Host\n---\n\nHost article\n",
	},
};

/**
 * The way a reader does it: the private page offers «Sign in with SSO», which builds the address of the sign-in
 * endpoint from the page the reader is on. The credentials are typed on the GES sign-in page that follows.
 */
const signInFromPage = async (page: Page, server: DocportalServer, article: string) => {
	await page.goto(`${server.url}${article}`);
	await expect(page.getByRole("heading", { name: "Sign in to continue" })).toBeVisible({ timeout: SSO_LOGIN });
	await page.getByRole("button", { name: "Sign in with SSO" }).click();

	await expect(page.getByRole("heading", { name: "Test sign in" })).toBeVisible({ timeout: SSO_LOGIN });
	await page.getByRole("textbox", { name: "Username" }).fill(env("E2E_TEST_WORKSPACE_OWNER_USERNAME"));
	await page.getByLabel("Password").fill(env("E2E_TEST_WORKSPACE_OWNER_PASSWORD"));
	await page.getByRole("button", { name: "Sign in" }).click({ timeout: SSO_LOGIN });
	await page.waitForURL((url) => url.origin === server.url, { timeout: SSO_LOGIN });
};

test.describe("DocPortal under BASE_PATH on the GES stand", () => {
	test.describe.configure({ mode: "serial" });
	test.setTimeout(180_000);

	let server: DocportalServer;

	test.beforeAll(async () => {
		test.setTimeout(120_000);
		server = await startDocportal(tree, { BASE_PATH: BASE });
	});

	test.afterAll(async () => {
		await server?.stop();
	});

	test("brings the reader back to the article they signed in from", async ({ page }) => {
		await signInFromPage(page, server, ARTICLE);

		await expect(page).toHaveURL(`${server.url}${ARTICLE}`);
		await expect(page.getByRole("heading", { name: "Host" })).toBeVisible();
	});

	// The catalog pages of a portal offer the sign-out of a workspace, which the portal refuses; its home page has the sign-out link.
	test("signs the reader out to the page they were on, not to the root of the host", async ({ page }) => {
		await signInFromPage(page, server, ARTICLE);
		await page.goto(`${server.url}${BASE}/`);
		await page.getByRole("button", { name: "Account" }).click();
		await page.getByRole("menuitem", { name: "Sign out" }).click();

		await expect(page).toHaveURL(`${server.url}${BASE}/`);
		await expect(page.getByRole("button", { name: "Account" })).toHaveCount(0);
	});

	test("does not send the reader to another site after sign-in", async ({ request }) => {
		const response = await request.get(
			`${server.url}${BASE}/api/auth/assert?oneTimeCode=unknown&from=${encodeURIComponent("https://evil.example/x")}`,
			{ maxRedirects: 0 },
		);

		expect(response.status()).toBe(307);
		expect(response.headers().location).toBe(`${BASE}/`);
	});

	test("answers 404 for a catalog that is not there", async ({ request }) => {
		const response = await request.get(`${server.url}${BASE}/no-such-catalog`);

		expect(response.status()).toBe(404);
	});

	test("answers 401 to a token GES does not know", async ({ request }) => {
		const response = await request.get(`${server.url}${BASE}/api/catalogs`, {
			headers: { authorization: "Bearer garbage" },
		});

		expect(response.status()).toBe(401);
	});

	test("serves the metrics", async ({ request }) => {
		const response = await request.get(`${server.url}${BASE}/api/metrics`);

		expect(response.status()).toBe(200);
		expect(await response.text()).toContain("api_http_requests_total");
	});
});
