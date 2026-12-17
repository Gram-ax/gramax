import { expect, type Page } from "@playwright/test";
import { GIT_CALL, GIT_SYNC, GIT_UI } from "@utils/budgets";
import { commitToRemote, type GitlabProject, nextTempRepoName } from "@utils/gitlab";
import { gitTest as test } from "@web/fixtures/git.fixture";
import { hookCatalogPage } from "@web/utils/hookPages";
import { remoteCatalogUrl } from "../catalog-setup";
import { fileExists, readRepoState, readWorkdirFile, waitForIndexed, writeWorkdirFile } from "./stash-helpers";
import { IGNORE_RULE, prepareStashCatalog } from "./stash-setup";

/**
 * Calling a conflicting sync off from the window that announces it.
 *
 * The conflict is already in the article by the time the window is up — the ingest runs before it,
 * and the repository is out of its merge state — so declining has nothing in git left to abort.
 * What it has to take away lives in the catalog: the markers, the frozen sides under
 * `.git/gramax`, the mark in the navigation and the name the publish button carries while a
 * conflict is open.
 */

test.use({ isolated: false });
test.describe.configure({ mode: "serial" });

const ARTICLE = "test.md";
const IGNORE_FILE = ".gitignore";
const MINE = "The release ships on Friday.";
const INCOMING = "The release ships on Monday.";
const MINE_IGNORE = `${IGNORE_RULE}\n*.mine\n`;
const INCOMING_IGNORE = `${IGNORE_RULE}\n*.theirs\n`;

let catalogName: string;
let project: GitlabProject;

const path = (file = ARTICLE) => `${catalogName}/${file}`;
const article = (body: string) => `---\ntitle: Test\n---\n\n${body}\n`;

type Manifest = {
	files: Record<string, { base?: { oid: string }; incoming?: { oid: string }; mineFallback?: { oid: string } }>;
};

const readManifest = async (page: Page): Promise<Manifest> =>
	JSON.parse(await readWorkdirFile(page, `${catalogName}/.git/gramax/conflicts.json`)) as Manifest;

const frozenOids = (manifest: Manifest) =>
	Object.values(manifest.files).flatMap((record) =>
		[record.base?.oid, record.incoming?.oid, record.mineFallback?.oid].filter(Boolean),
	);

test.describe("a conflicting sync is called off from its window", () => {
	test.beforeAll(async ({ sharedPage, basePage, startUrl }, testInfo) => {
		const catalogPage = await hookCatalogPage({ sharedPage, basePage, startUrl }, testInfo);
		const tempRepoName = nextTempRepoName(testInfo.workerIndex);
		catalogName = tempRepoName;
		project = await prepareStashCatalog(catalogPage, sharedPage, { name: catalogName });

		await catalogPage.git().assertCurrentBranch("master");
	});

	test("declining leaves my version, no marks and nothing frozen", async ({ catalogPage, sharedPage }) => {
		await catalogPage.goto(remoteCatalogUrl(catalogName));
		await catalogPage.waitForLoad();

		await writeWorkdirFile(sharedPage, path(), article(MINE));
		// The stash is decided on the index: a pull that starts before the write lands there takes
		// nothing aside, and there is no conflict to decline.
		await waitForIndexed(sharedPage, path());
		await commitToRemote(
			project.id,
			[{ action: "update", content: article(INCOMING), filePath: ARTICLE }],
			"e2e: conflicting remote edit",
		);

		await catalogPage.git().sync();
		await expect(catalogPage.git().syncConflictAlert).toBeVisible({ timeout: GIT_SYNC });

		// The freeze runs with the ingest, several steps after the pull: the oids it wrote are read
		// here so the assertions after the abort can name the very files that must be gone.
		let frozen: string[] = [];
		await expect(async () => {
			frozen = frozenOids(await readManifest(sharedPage));
			expect(frozen.length).toBeGreaterThan(0);
		}).toPass({ timeout: GIT_CALL });
		for (const oid of frozen) {
			expect(await fileExists(sharedPage, `${catalogName}/.git/gramax/blobs/${oid}`)).toBe(true);
		}

		await catalogPage.git().abortConflict();

		// The decline empties the manifest first and sweeps the frozen files after it: it is over when both are gone.
		await expect(async () => {
			expect((await readManifest(sharedPage)).files).toEqual({});
			for (const oid of frozen) {
				expect(await fileExists(sharedPage, `${catalogName}/.git/gramax/blobs/${oid}`)).toBe(false);
			}
		}).toPass({ timeout: GIT_CALL });

		const saved = await readWorkdirFile(sharedPage, path());
		expect(saved).not.toContain("<<<<<<<");
		expect(saved).toContain(MINE);
		expect(saved).not.toContain(INCOMING);
		expect((await readRepoState(sharedPage, catalogName)).value).toBe("default");

		await expect(sharedPage.getByRole("img", { name: "Article has unresolved conflicts" })).toBeHidden({
			timeout: GIT_UI,
		});
		await expect(sharedPage.getByRole("button", { name: "Catalog has unresolved conflicts" })).toBeHidden();
		await expect(sharedPage.getByRole("button", { name: "Publish changes" })).toBeVisible({ timeout: GIT_UI });
	});

	/**
	 * The same decline over a sync that also touched a file the articles know nothing about.
	 *
	 * That file keeps the repository in its conflict state — the merge editor is its way out — so the
	 * decline goes down the other path, and it has to put both sides of the sync back, not just the
	 * article's.
	 */
	test("declining also puts back a file that is not an article", async ({ catalogPage, sharedPage }) => {
		await catalogPage.goto(remoteCatalogUrl(catalogName));
		await catalogPage.waitForLoad();

		await writeWorkdirFile(sharedPage, path(), article(MINE));
		await writeWorkdirFile(sharedPage, path(IGNORE_FILE), MINE_IGNORE);
		await waitForIndexed(sharedPage, path(), path(IGNORE_FILE));
		await commitToRemote(
			project.id,
			[
				{ action: "update", content: article(INCOMING), filePath: ARTICLE },
				{ action: "update", content: INCOMING_IGNORE, filePath: IGNORE_FILE },
			],
			"e2e: one sync, an article and a file beside it",
		);

		await catalogPage.git().sync();
		await expect(catalogPage.git().syncConflictAlert).toBeVisible({ timeout: GIT_SYNC });
		// The file that is not an article is what keeps the repository in its conflict state.
		await expect(async () => {
			expect((await readRepoState(sharedPage, catalogName)).value).toBe("stashConflict");
		}).toPass({ timeout: GIT_CALL });

		await catalogPage.git().abortConflict();

		await expect(async () => {
			expect((await readManifest(sharedPage)).files).toEqual({});
			expect((await readRepoState(sharedPage, catalogName)).value).toBe("default");
		}).toPass({ timeout: GIT_CALL });

		const savedArticle = await readWorkdirFile(sharedPage, path());
		expect(savedArticle).toContain(MINE);
		expect(savedArticle).not.toContain(INCOMING);
		expect(savedArticle).not.toContain("<<<<<<<");

		const savedIgnore = await readWorkdirFile(sharedPage, path(IGNORE_FILE));
		expect(savedIgnore.trim()).toBe(MINE_IGNORE.trim());
		expect(savedIgnore).not.toContain("<<<<<<<");

		await expect(sharedPage.getByRole("button", { name: "Catalog has unresolved conflicts" })).toBeHidden();
		await expect(sharedPage.getByRole("button", { name: "Publish changes" })).toBeVisible({ timeout: GIT_UI });
	});
});
