import { expect, type Page } from "@playwright/test";
import CatalogPage from "@web/pom/catalog.page";
import { ArticleEditorPom } from "@web/pom/editor.pom";
import { enterpriseTest, type FreshSession } from "../fixtures/enterprise.fixture";
import type { EnterpriseRole } from "../pom/enterprise.pom";
import {
	readConfigFile,
	reloadGesConfig,
	snapshotConfigFile,
	withStandConfigLock,
	writeConfigFile,
} from "../utils/standConfig";
import { openHome } from "./catalog-delete/catalogCards";

// Without the GES event the app reads rights and settings again only after GES_REFRESH_INTERVAL (10 min),
// far past these waits.
const EDITOR_CATALOG = "editor";
const EDITOR_CATALOG_CONFIG = `repositories/gramax-test/${EDITOR_CATALOG}.yaml`;
const OWN_CATALOG = "reader";
// The app waits up to 3 s before it asks GES again, then reads rights, catalogs and the page.
const LIVE_UPDATE = 20_000;
const GES_ROUND_TRIP = 30_000;

enterpriseTest.describe.configure({ timeout: 3 * 60_000 });

const catalogHeading = (page: Page, name: string) => page.getByRole("heading", { name, exact: true });

/** A config change made before the socket is up reaches the app with its first load, and proves nothing. */
const watchGesSocket = (page: Page) => {
	let connected = false;
	page.on("websocket", (ws) => {
		if (!ws.url().includes("/enterprise/ws/notifications")) return;
		ws.on("framereceived", ({ payload }) => {
			if (String(payload).includes('"connectionEstablished"')) connected = true;
		});
	});
	return () => expect.poll(() => connected, { timeout: GES_ROUND_TRIP }).toBe(true);
};

const openSignedIn = async (newSession: (role: EnterpriseRole) => Promise<FreshSession>, role: EnterpriseRole) => {
	const session = await newSession(role);
	const socketUp = watchGesSocket(session.page);
	await session.signIn();
	await socketUp();
	return session.page;
};

const openAsReader = async (newSession: (role: EnterpriseRole) => Promise<FreshSession>) => {
	const page = await openSignedIn(newSession, "reader");
	await expect(catalogHeading(page, OWN_CATALOG)).toBeVisible({ timeout: GES_ROUND_TRIP });
	return page;
};

const grantReader = async () => {
	const config = await readConfigFile(EDITOR_CATALOG_CONFIG);
	await writeConfigFile(
		EDITOR_CATALOG_CONFIG,
		`${config.trimEnd()}\n  reader:\n    users:\n      - value: reader@test.com\n    gxGroups: []\n`,
	);
	await reloadGesConfig();
};

enterpriseTest.describe("GES config change on an open page", () => {
	enterpriseTest("a catalog granted in GES appears on the open home page", async ({ newSession }) => {
		await withStandConfigLock(async () => {
			const restore = await snapshotConfigFile(EDITOR_CATALOG_CONFIG);
			try {
				const page = await openAsReader(newSession);
				await expect(catalogHeading(page, EDITOR_CATALOG)).toBeHidden();

				await grantReader();

				await expect(catalogHeading(page, EDITOR_CATALOG)).toBeVisible({ timeout: LIVE_UPDATE });
			} finally {
				await restore();
			}
		});
	});

	enterpriseTest("a workspace renamed in GES shows its new name on the open page", async ({ newSession }) => {
		await withStandConfigLock(async () => {
			const restore = await snapshotConfigFile("workspace.yaml");
			const renamed = `e2e-live-${Date.now()}`;
			try {
				const page = await openAsReader(newSession);

				const workspace = await readConfigFile("workspace.yaml");
				await writeConfigFile("workspace.yaml", workspace.replace(/^name: .*$/m, `name: ${renamed}`));
				await reloadGesConfig();

				await expect(page.getByRole("button", { name: renamed })).toBeVisible({ timeout: LIVE_UPDATE });
			} finally {
				await restore();
			}
		});
	});

	enterpriseTest(
		"an editor demoted to reader in GES gets the open article read-only",
		async ({ newSession, baseURL }) => {
			await withStandConfigLock(async () => {
				const restore = await snapshotConfigFile(EDITOR_CATALOG_CONFIG);
				try {
					const page = await openSignedIn(newSession, "editor");
					await openHome(page, EDITOR_CATALOG);
					const catalogPage = new CatalogPage(page, baseURL!);
					await catalogPage.goto(`/gramax-test/${EDITOR_CATALOG}/master/-`);
					const editor = new ArticleEditorPom(catalogPage);
					await expect(editor.body).toBeVisible({ timeout: GES_ROUND_TRIP });

					const config = await readConfigFile(EDITOR_CATALOG_CONFIG);
					await writeConfigFile(EDITOR_CATALOG_CONFIG, config.replace(/^ {2}editor:$/m, "  reader:"));
					await reloadGesConfig();

					await expect(editor.body).toHaveCount(0, { timeout: LIVE_UPDATE });
				} finally {
					await restore();
				}
			});
		},
	);
});
