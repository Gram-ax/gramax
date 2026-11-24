import { expect } from "@playwright/test";
import { GIT_CALL, GIT_PUBLISH, GIT_SYNC, GIT_UI } from "@utils/budgets";
import { commitToRemote, type GitlabProject, nextTempRepoName } from "@utils/gitlab";
import { attachTimings, measure } from "@utils/timings";
import { gitTest as test } from "@web/fixtures/git.fixture";
import type CatalogPage from "@web/pom/catalog.page";
import { chooseConflictVersion, closeConflictPanel } from "@web/pom/conflict-panel.pom";
import { hookCatalogPage } from "@web/utils/hookPages";
import { remoteCatalogUrl } from "../catalog-setup";
import {
	listRepoStashes,
	openRepository,
	readRepoState,
	readSyncCount,
	readWorkdirFile,
	waitForIndexed,
	writeWorkdirFile,
} from "./stash-helpers";
import { prepareStashCatalog } from "./stash-setup";

test.use({ isolated: false });
test.describe.configure({ mode: "serial" });

const ARTICLE = "test.md";

let catalogName: string;
let project: GitlabProject;

const CONFLICT_STRIPE = "Conflict";

const path = () => `${catalogName}/${ARTICLE}`;
const article = (body: string) => `---\ntitle: Test\n---\n\n${body}\n`;

type Manifest = {
	files: Record<string, { unresolvedCount: number }>;
	operations: Record<string, { stashOids: string[] }>;
};

/** `.git/gramax/conflicts.json` — read from disk, not through the app. */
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

	// A case can leave the app anywhere — the catalog is where the conflicted article is read from.
	await catalogPage.goto(remoteCatalogUrl(catalogName));
	await catalogPage.waitForLoad();

	// A sync leaves the catalog on whichever article it was reading; the one that is already open is
	// a button in the navigation rather than a link.
	const link = page.getByRole("navigation", { name: "Catalog navigation" }).getByRole("link", { name: "Test" });
	if (await link.isVisible()) await link.click();

	await takeIncomingInArticle(page);
	await expect(async () => {
		expect(await readWorkdirFile(page, path())).not.toContain("<<<<<<<");
	}).toPass({ timeout: GIT_CALL });
	await expect(catalogPage.git().publishButton.or(catalogPage.git().syncTrigger).first()).toBeVisible({
		timeout: GIT_CALL,
	});
};

/**
 * Sets both sides editing the same line and syncs the catalog, which makes the stash apply conflict.
 *
 * The local edit is never published, so it lives in the stash the pull takes, and the stash takes only
 * what the index holds. The remote edit lands on the same line of the same file, so replaying the stash
 * on top cannot merge cleanly.
 *
 * Both edits are in place before the catalog opens. The app may offer to synchronize on open, or
 * the same sync can be started from the toolbar.
 */
const raiseConflict = async (catalogPage: CatalogPage, page: Parameters<typeof writeWorkdirFile>[0], tag: string) => {
	await openRepository(page, catalogName);
	await writeWorkdirFile(page, path(), article(`Local edit ${tag}`));
	await waitForIndexed(page, path());
	await commitToRemote(
		project.id,
		[{ action: "update", content: article(`Remote edit ${tag}`), filePath: ARTICLE }],
		`e2e: conflicting remote edit ${tag}`,
	);

	await catalogPage.goto(remoteCatalogUrl(catalogName));
	const git = catalogPage.git();
	await expect(async () => {
		if (await git.syncConflictAlert.isVisible()) return;
		if (await git.syncPrompt.isVisible()) {
			await git.confirmSyncPrompt();
			return;
		}
		// Recheck the prompt if it appears while the toolbar click is waiting.
		await expect(git.syncTrigger).toHaveAttribute("aria-busy", "false", { timeout: 1000 });
		await git.syncTrigger.click({ timeout: 1000 });
	}).toPass({ timeout: GIT_CALL });
	await expect(git.syncConflictAlert).toBeVisible({ timeout: GIT_SYNC });
};

test.describe("a stash that cannot be replayed becomes a conflict", () => {
	test.beforeAll(async ({ sharedPage, basePage, startUrl }, testInfo) => {
		const catalogPage = await hookCatalogPage({ sharedPage, basePage, startUrl }, testInfo);
		const tempRepoName = nextTempRepoName(testInfo.workerIndex);
		catalogName = tempRepoName;
		project = await prepareStashCatalog(catalogPage, sharedPage, { name: catalogName });

		await catalogPage.git().assertCurrentBranch("master");
	});

	test("overlapping edits are taken into the article, and the stash waits behind them", async ({
		catalogPage,
		sharedPage,
	}, testInfo) => {
		await measure(testInfo, "sync-conflict", () => raiseConflict(catalogPage, sharedPage, "sy-04"));

		await expect(catalogPage.git().syncConflictAlert).toBeVisible({ timeout: GIT_PUBLISH });

		// An article carries its conflict in the document, so git is out of its modal state: editing
		// and syncing stay available while the decision is open.
		await expect(async () => {
			expect((await readManifest(sharedPage)).files[ARTICLE]?.unresolvedCount).toBe(1);
		}).toPass({ timeout: GIT_CALL });
		expect((await readRepoState(sharedPage, catalogName)).value).toBe("default");
		expect(await readWorkdirFile(sharedPage, path())).toContain("<<<<<<<");

		// The stash outlives the ingest and is named by the operation that is still open: it is the
		// working copy as it was before the sync, and the only way back if the reader calls it off.
		const stash = heldStash(await readManifest(sharedPage));
		expect(stash).toBeTruthy();
		expect(await listRepoStashes(sharedPage, catalogName)).toContain(stash);

		await attachTimings(testInfo);
	});

	test("resolving the conflict in the article drops the stash it was holding", async ({
		catalogPage,
		sharedPage,
	}) => {
		const stash = heldStash(await readManifest(sharedPage));

		await resolveInArticle(catalogPage, sharedPage);

		// Answered, but not finished: until something else moves the repository the decision can still
		// be changed, and the stash is what it would be changed against.
		await expect(async () => {
			expect((await readManifest(sharedPage)).files[ARTICLE]?.unresolvedCount).toBe(0);
		}).toPass({ timeout: GIT_CALL });
		expect(await listRepoStashes(sharedPage, catalogName)).toContain(stash);
		// Taking the repository's side leaves the article byte-for-byte as the repository has it.
		await catalogPage.git().assertNothingToPublish();

		// The next sync is what finishes the operation, and the stash goes with it.
		await catalogPage.goto(remoteCatalogUrl(catalogName));
		await catalogPage.waitForLoad();
		await catalogPage.git().sync();
		await expect(async () => {
			expect((await readManifest(sharedPage)).files[ARTICLE]).toBeUndefined();
			expect(await listRepoStashes(sharedPage, catalogName)).not.toContain(stash);
		}).toPass({ timeout: GIT_SYNC });
	});

	test("aborting the conflict rewinds to before the pull and puts the local edit back", async ({
		catalogPage,
		sharedPage,
	}) => {
		// The resolved content from the previous case is still uncommitted, which is fine: it is one
		// more local change for this stash to carry. Publishing it first is not possible anyway —
		// resolving through the command leaves the publish panel out of step until a reload, and
		// `raiseConflict` reloads on its way in.
		await raiseConflict(catalogPage, sharedPage, "cf-02");
		await expect(async () => {
			expect((await readManifest(sharedPage)).files[ARTICLE]?.unresolvedCount).toBe(1);
		}).toPass({ timeout: GIT_CALL });

		await catalogPage.git().abortConflict();

		// Abort resets hard to the commit the operation started from and applies its stash: the local
		// edit is back, the pulled commit is gone again, so the same change is waiting to be pulled a
		// second time. Git was out of its modal state by then — the manifest is what the abort reads.
		//
		// Both are polled together, and that is the point: `abortConflict` waits for the alert to
		// close, not for the command behind it, and the command clears the state only after it has
		// put the working copy back (`RepositoryState.abortMerge`). Asserting the state after the
		// file settled reads that gap and fails there.
		await expect(async () => {
			const saved = await readWorkdirFile(sharedPage, path());
			// The stash holds the working copy as the editor last wrote it, which is the same text
			// without the trailing newline the raw write put there.
			expect(saved.trim()).toBe(article("Local edit cf-02").trim());
			expect((await readRepoState(sharedPage, catalogName)).value).toBe("default");
		}).toPass({ timeout: GIT_CALL });

		// A reload, not `goto`: the abort keeps the open article, `goto` to the address the page is
		// already on does not reload, and the cached sync count is only recounted when the app starts.
		await sharedPage.reload();
		await catalogPage.waitForLoad();
		expect((await readSyncCount(sharedPage, catalogName)).pull).toBeGreaterThan(0);
	});

	test("a reload leaves the conflict in the article and the stash behind it", async ({ catalogPage, sharedPage }) => {
		await raiseConflict(catalogPage, sharedPage, "cf-05");
		await expect(async () => {
			expect((await readManifest(sharedPage)).files[ARTICLE]?.unresolvedCount).toBe(1);
		}).toPass({ timeout: GIT_CALL });
		const stash = heldStash(await readManifest(sharedPage));

		// A reload, not `goto`: `raiseConflict` already stands on the catalog, and only a fresh start of the
		// app opens the repository anew — the moment it replays the stashes left behind.
		await sharedPage.reload();
		await catalogPage.waitForLoad();

		// The reopen replays stashes nobody is holding. This one is held by the open operation, so it
		// stays where it is instead of being applied over the conflict being decided.
		expect(heldStash(await readManifest(sharedPage))).toBe(stash);
		expect(await listRepoStashes(sharedPage, catalogName)).toContain(stash);
		expect((await readManifest(sharedPage)).files[ARTICLE]?.unresolvedCount).toBe(1);
		expect(await readWorkdirFile(sharedPage, path())).toContain("<<<<<<<");

		// Left resolved, and finished by a sync, so the temp repository is not deleted mid-conflict.
		await resolveInArticle(catalogPage, sharedPage);
		await expect(async () => {
			expect((await readManifest(sharedPage)).files[ARTICLE]?.unresolvedCount).toBe(0);
		}).toPass({ timeout: GIT_CALL });
		await catalogPage.goto(remoteCatalogUrl(catalogName));
		await catalogPage.waitForLoad();
		await catalogPage.git().sync();
		await expect(async () => {
			expect(await listRepoStashes(sharedPage, catalogName)).not.toContain(stash);
		}).toPass({ timeout: GIT_SYNC });
	});
});
