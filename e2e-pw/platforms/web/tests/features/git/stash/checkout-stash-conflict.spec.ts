import { expect } from "@playwright/test";
import { GIT_CALL, GIT_UI } from "@utils/budgets";
import { nextTempRepoName } from "@utils/gitlab";
import { attachTimings, measure } from "@utils/timings";
import { gitTest as test } from "@web/fixtures/git.fixture";
import type CatalogPage from "@web/pom/catalog.page";
import { chooseConflictVersion, closeConflictPanel } from "@web/pom/conflict-panel.pom";
import { ArticleEditorPom } from "@web/pom/editor.pom";
import { hookCatalogPage } from "@web/utils/hookPages";
import { remoteCatalogUrl } from "../catalog-setup";
import { listRepoStashes, readRepoState, readWorkdirFile } from "./stash-helpers";
import { prepareStashCatalog } from "./stash-setup";

test.use({ isolated: false });
test.describe.configure({ mode: "serial" });

const BRANCH = "co-10";
const ARTICLE = "test.md";
const BRANCH_TEXT = "Committed on the branch";
const MASTER_TEXT = "Edited on master, never published";

let catalogName: string;

const CONFLICT_STRIPE = "Conflict";

const path = () => `${catalogName}/${ARTICLE}`;

type Manifest = {
	files: Record<string, { unresolvedCount: number }>;
	operations: Record<string, { stashOids: string[] }>;
};

const readManifest = async (page: Parameters<typeof readWorkdirFile>[0]): Promise<Manifest> =>
	JSON.parse(await readWorkdirFile(page, `${catalogName}/.git/gramax/conflicts.json`)) as Manifest;

const heldStash = (manifest: Manifest) => (Object.values(manifest.operations)[0]?.stashOids ?? []).at(-1) ?? null;

/** The conflict is decided in the window the stripe opens — there is no second set of buttons. */
const takeIncomingInArticle = async (page: Parameters<typeof readWorkdirFile>[0]) => {
	const stripe = page.getByRole("button", { exact: true, name: CONFLICT_STRIPE }).first();
	await expect(stripe).toBeVisible({ timeout: GIT_UI });
	await stripe.click();

	const popover = page.getByRole("dialog", { name: "Conflict" });
	await expect(popover).toBeVisible({ timeout: GIT_UI });
	await chooseConflictVersion(popover, "incoming");
	await closeConflictPanel(page);
};

/** Decides the conflict where the reader meets it — in the article. */
const resolveInArticle = async (catalogPage: CatalogPage, page: Parameters<typeof readWorkdirFile>[0]) => {
	const alert = catalogPage.git().syncConflictAlert;
	// The window that announced the conflict is still up, and its other button is the abort.
	if (await alert.isVisible()) {
		await alert.getByRole("button", { name: "Resolve conflict" }).click();
		await expect(alert).toBeHidden({ timeout: GIT_CALL });
	}

	// A case can leave the app anywhere, and the article that holds the conflict is a link in the
	// navigation unless it is the one already open.
	await catalogPage.goto(remoteCatalogUrl(catalogName, undefined, BRANCH));
	await catalogPage.waitForLoad();
	const link = page.getByRole("navigation", { name: "Catalog navigation" }).getByRole("link", { name: "Test" });
	if (await link.isVisible()) await link.click();

	await takeIncomingInArticle(page);
	await expect(async () => {
		expect(await readWorkdirFile(page, path())).not.toContain("<<<<<<<");
	}).toPass({ timeout: GIT_CALL });
};

test.describe("a checkout whose stash cannot be replayed", () => {
	test.beforeAll(async ({ sharedPage, basePage, startUrl }, testInfo) => {
		const catalogPage = await hookCatalogPage({ sharedPage, basePage, startUrl }, testInfo);
		const tempRepoName = nextTempRepoName(testInfo.workerIndex);
		catalogName = tempRepoName;
		await prepareStashCatalog(catalogPage, sharedPage, { name: catalogName });

		const git = catalogPage.git();
		await git.createBranch(BRANCH);

		// Through the editor rather than the file provider: the publish panel is fed by the UI's own
		// index service, and a write straight to disk reaches git without the panel ever hearing of it
		// — the change is real, but there is nothing on screen to publish.
		const editor = new ArticleEditorPom(catalogPage);
		await editor.rewrite(BRANCH_TEXT);
		await editor.assertMarkdownContains(BRANCH_TEXT);

		await git.publish("e2e: change the article on the branch");

		await git.switchBranch("master");
		await git.assertCurrentBranch("master");
	});

	test("the overlap is taken into the article, and the checkout announces it", async ({
		catalogPage,
		sharedPage,
	}, testInfo) => {
		await catalogPage.goto(remoteCatalogUrl(catalogName));
		await catalogPage.waitForLoad();

		const editor = new ArticleEditorPom(catalogPage);
		await editor.rewrite(MASTER_TEXT);
		await editor.assertMarkdownContains(MASTER_TEXT);

		const git = catalogPage.git();
		await measure(testInfo, "checkout-conflict-ui", () => git.switchBranch(BRANCH));

		// The article carries the conflict, so the repository comes out of its modal state; the branch
		// that was checked out stays checked out, and the way back is the stash the operation holds.
		await expect(async () => {
			expect((await readManifest(sharedPage)).files[ARTICLE]?.unresolvedCount).toBe(1);
		}).toPass({ timeout: GIT_CALL });
		expect((await readRepoState(sharedPage, catalogName)).value).toBe("default");
		expect(await readWorkdirFile(sharedPage, path())).toContain("<<<<<<<");

		const stash = heldStash(await readManifest(sharedPage));
		expect(stash).toBeTruthy();
		expect(await listRepoStashes(sharedPage, catalogName)).toContain(stash);

		// The checkout answers for its own conflicts, so the window comes up even though git is out of
		// its modal state. The merge editor stays shut: the article is what holds the decision.
		await expect(git.syncConflictAlert).toBeVisible({ timeout: GIT_CALL });
		await expect(git.conflictResolver).toBeHidden();

		await attachTimings(testInfo);
	});

	test("resolving it in the article leaves the branch that was checked out", async ({ catalogPage, sharedPage }) => {
		await resolveInArticle(catalogPage, sharedPage);

		// Answered, and kept open to be changed until something else moves the repository.
		await expect(async () => {
			expect((await readManifest(sharedPage)).files[ARTICLE]?.unresolvedCount).toBe(0);
		}).toPass({ timeout: GIT_CALL });
		expect(await readWorkdirFile(sharedPage, path())).toContain(BRANCH_TEXT);

		await catalogPage.goto(remoteCatalogUrl(catalogName, undefined, BRANCH));
		await catalogPage.waitForLoad();
		await catalogPage.git().assertCurrentBranch(BRANCH);
	});
});
