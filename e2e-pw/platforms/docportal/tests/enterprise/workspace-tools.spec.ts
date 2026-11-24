import { expect, type Page, test } from "@playwright/test";
import { SSO_LOGIN } from "@utils/budgets";
import { env } from "@utils/utils";
import { ownedTool, toolFile } from "@web/enterprise/utils/toolsData";
import { toolsRepoPath, writeToolsFiles } from "@web/enterprise/utils/toolsRepo";
import { type DocportalServer, sendPushHook, startDocportal } from "./docportalServer";

/**
 * A DocPortal on the GES stand: a published article with a workspace fragment. The server clones the
 * tools catalog itself when it starts, with its own credentials, and a webhook for the tools
 * repository pulls a new version in.
 */

const CATALOG = "e2e-docportal";
const FRAGMENT = ownedTool("ws-docportal", "DocPortal fragment", "fragments", "unused");
const version = (n: number, run: string) => `DocPortal fragment v${n} of run ${run}`;

/** A server-rendered page: each load renders anew, so the text is polled by loading the page again. */
const expectRendered = async (page: Page, url: string, text: string, timeout: number) => {
	await expect
		.poll(
			async () => {
				await page.goto(url, { waitUntil: "domcontentloaded" });
				return await page.getByText(text, { exact: true }).count();
			},
			{ timeout, intervals: [1000, 2000, 3000], message: `${url} renders "${text}"` },
		)
		.toBeGreaterThan(0);
};

/**
 * The page's scripts ran: a menu opens, which only the live app can do. A signed-in DocPortal page
 * fails hydration and renders again on the client (so on the base branch too, unrelated to the
 * workspace tools), so what the reader sees afterwards is the client's own rendering.
 */
const expectScriptsRan = async (page: Page) => {
	await page.getByTestId("catalog-actions").click();
	await expect(page.getByRole("menu")).toBeVisible();
	await page.keyboard.press("Escape");
};

/** DocPortal signs in on the server: its login endpoint sends the browser through the GES sign-in page and back. */
const signIn = async (page: Page, server: DocportalServer, from: string, role = "WORKSPACE_OWNER") => {
	await page.goto(`${server.url}/api/auth/login?from=${encodeURIComponent(from)}`);
	await expect(page.getByRole("heading", { name: "Test sign in" })).toBeVisible({ timeout: SSO_LOGIN });
	await page.getByRole("textbox", { name: "Username" }).fill(env(`E2E_TEST_${role}_USERNAME`));
	await page.getByLabel("Password").fill(env(`E2E_TEST_${role}_PASSWORD`));
	await page.getByRole("button", { name: "Sign in" }).click({ timeout: SSO_LOGIN });
	await page.waitForURL((url) => url.origin === server.url, { timeout: SSO_LOGIN });
};

// Every DocPortal here listens on the one port GES lets sign in from, so the file runs its servers one after another.
test.describe.configure({ mode: "default" });

const hostArticle = {
	".doc-root.yaml": "title: E2E DocPortal\nsyntax: xml\n",
	"host.md": `---\ntitle: Host\n---\n\nBefore the fragment\n\n<fragment id="${FRAGMENT.id}" type="workspace" branch="master"/>\n`,
};

test.describe("Workspace fragment on a DocPortal", () => {
	test.describe.configure({ mode: "serial" });
	test.setTimeout(180_000);

	const run = String(Date.now());
	let server: DocportalServer;

	test.beforeAll(async () => {
		test.setTimeout(120_000);
		await writeToolsFiles(toolFile(FRAGMENT, 70, version(1, run)), "e2e: DocPortal fragment v1");
		server = await startDocportal({ [CATALOG]: hostArticle });
	});

	test.afterAll(async () => {
		await server?.stop();
	});

	test("shows the fragment from origin/master once the server has started", async ({ page }) => {
		await signIn(page, server, `/${CATALOG}/host`);
		await expectRendered(page, `${server.url}/${CATALOG}/host`, version(1, run), 120_000);
		await expect(page.getByText("Before the fragment")).toBeVisible();
		await expectScriptsRan(page);
		await expect(page.getByText(version(1, run), { exact: true })).toBeVisible();
	});

	test("shows the new version after the webhook for the tools repository", async ({ page }) => {
		await signIn(page, server, `/${CATALOG}/host`);
		await writeToolsFiles(toolFile(FRAGMENT, 70, version(2, run)), "e2e: DocPortal fragment v2");
		const repositoryUrl = `${env("GES_URL")}/${toolsRepoPath()}.git`;
		expect(await sendPushHook(server, repositoryUrl)).toMatchObject({ status: "accepted" });

		await expectRendered(page, `${server.url}/${CATALOG}/host`, version(2, run), 60_000);
		await expectScriptsRan(page);
		await expect(page.getByText(version(2, run), { exact: true })).toBeVisible();
	});
});

test.describe("Workspace tools a DocPortal could not clone", () => {
	test.setTimeout(180_000);

	let server: DocportalServer;

	test.beforeAll(async () => {
		test.setTimeout(120_000);
		server = await startDocportal({ [CATALOG]: hostArticle }, { AUTO_PULL_TOKEN: "e2e-token-without-access" });
	});

	test.afterAll(async () => {
		await server?.stop();
	});

	/** The failed clone reached the page: the state the client fetched carries its error. */
	const failedState = (page: Page) =>
		page.waitForResponse(
			async (res) => {
				if (!res.url().includes("/api/workspaceTools/getState")) return false;
				const state = await res.json().catch(() => null);
				return !!state?.error;
			},
			{ timeout: SSO_LOGIN + 60_000 },
		);

	const errorModal = (page: Page) => page.getByRole("alertdialog", { name: "Failed to load shared materials" });

	// The client rule itself is unit-tested (`WorkspaceToolsRoot.unit`); for a reader nothing on the page follows the
	// state, so this check rests on the quiet network after it arrived.
	test("show a reader no error, as before", async ({ page }) => {
		const failed = failedState(page);
		await signIn(page, server, "/", "READER");
		await failed;
		await page.waitForLoadState("networkidle");

		await expect(errorModal(page)).toHaveCount(0);
	});

	test("refuse a reader the reload", async ({ page }) => {
		await signIn(page, server, "/", "READER");

		const refused = await page.request.get(`${server.url}/api/workspaceTools/reload`);

		expect(refused.status()).toBe(500);
		expect(JSON.stringify(await refused.json())).toContain(
			"Only someone who can edit the workspace tools reloads them in a read-only app",
		);
	});

	test("show an editor of the tools the error with Reload", async ({ page }) => {
		await signIn(page, server, "/");

		await expect(errorModal(page)).toBeVisible({ timeout: 60_000 });
		await expect(errorModal(page).getByRole("button", { name: "Reload" })).toBeVisible();
	});

	test("clone again on the server on Reload from the error, which fails again and says so", async ({ page }) => {
		await signIn(page, server, "/");
		const modal = errorModal(page);
		await expect(modal).toBeVisible({ timeout: 60_000 });

		const reloaded = page.waitForResponse((res) => res.url().includes("/api/workspaceTools/reload"), {
			timeout: 60_000,
		});
		await modal.getByRole("button", { name: "Reload" }).click();
		const answer = await reloaded;
		expect(answer.status()).toBe(200);
		expect(await answer.json()).toMatchObject({ kind: "done", state: { enabled: true } });
		// The token still has no access, so the clone fails again and says so.
		await expect(modal).toBeVisible({ timeout: 60_000 });
	});
});
