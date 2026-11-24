import { expect } from "@playwright/test";
import { GIT_CALL } from "@utils/budgets";
import { nextTempRepoName } from "@utils/gitlab";
import { gitTest as test } from "@web/fixtures/git.fixture";
import { ArticleEditorPom } from "@web/pom/editor.pom";
import { hookCatalogPage } from "@web/utils/hookPages";
import { remoteCatalogUrl } from "../catalog-setup";
import { readBranchHead, readRepoState, readWorkdirFile, waitForIndexed } from "./stash-helpers";
import { prepareStashCatalog } from "./stash-setup";

test.use({ isolated: false });
test.describe.configure({ mode: "serial" });

const BRANCH = "co-11";
const ARTICLE = "test.md";
const BRANCH_TEXT = "Committed on the branch";
const MASTER_TEXT = "Edited on master, never published";

let catalogName: string;
let branchHead: string;

const path = () => `${catalogName}/${ARTICLE}`;

// A catalog of its own rather than a case appended to `checkout-stash-conflict`: aborting clears the
// state and moves the repository back, which is not what the cases after it are set up for.
test.describe("aborting a checkout whose stash cannot be replayed", () => {
	test.beforeAll(async ({ sharedPage, basePage, startUrl }, testInfo) => {
		const catalogPage = await hookCatalogPage({ sharedPage, basePage, startUrl }, testInfo);
		const tempRepoName = nextTempRepoName(testInfo.workerIndex);
		catalogName = tempRepoName;
		await prepareStashCatalog(catalogPage, sharedPage, { name: catalogName });

		const git = catalogPage.git();
		await git.createBranch(BRANCH);

		const editor = new ArticleEditorPom(catalogPage);
		await editor.rewrite(BRANCH_TEXT);
		await editor.assertMarkdownContains(BRANCH_TEXT);

		await git.publish("e2e: change the article on the branch");
		branchHead = await readBranchHead(sharedPage, catalogName, BRANCH);
		expect(branchHead).toBeTruthy();

		await git.switchBranch("master");
		await git.assertCurrentBranch("master");
	});

	test("cancelling leaves the branch that was checked out exactly where it was", async ({
		catalogPage,
		sharedPage,
	}) => {
		await catalogPage.goto(remoteCatalogUrl(catalogName));
		await catalogPage.waitForLoad();

		const editor = new ArticleEditorPom(catalogPage);
		await editor.rewrite(MASTER_TEXT);
		await editor.assertMarkdownContains(MASTER_TEXT);
		await waitForIndexed(sharedPage, path());

		const git = catalogPage.git();
		await git.switchBranch(BRANCH);

		// The conflict is in the article and the checkout stands; the way back is the stash the
		// operation holds. The branch itself is read after the window is gone — it covers the panel
		// that names it.
		await expect(async () => {
			expect(await readWorkdirFile(sharedPage, path())).toContain("<<<<<<<");
		}).toPass({ timeout: GIT_CALL });

		// Cancelling goes back to the commit the checkout started from, on the branch it started from.
		// Resetting without going back there first would move the branch just checked out onto that
		// commit and lose everything published on it.
		await catalogPage.git().abortConflict();

		// Both together: the article the window left open is saved on its own schedule, and a save that
		// lands after the abort writes the conflict it was still holding back into the manifest.
		await expect(async () => {
			expect((await readRepoState(sharedPage, catalogName)).value).toBe("default");
			expect(
				JSON.parse(await readWorkdirFile(sharedPage, `${catalogName}/.git/gramax/conflicts.json`)).files,
			).toEqual({});
		}).toPass({ timeout: GIT_CALL });

		expect(await readBranchHead(sharedPage, catalogName, BRANCH)).toBe(branchHead);
		const saved = await readWorkdirFile(sharedPage, path());
		expect(saved).toContain(MASTER_TEXT);
		expect(saved).not.toContain("<<<<<<<");
	});
});
