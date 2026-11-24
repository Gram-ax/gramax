import { expect, type Page } from "@playwright/test";
import { GIT_CALL, GIT_PUBLISH, GIT_SYNC, GIT_UI } from "@utils/budgets";
import { commitToRemote, createRemoteBranch, getProject, nextTempRepoName, readRemoteFile } from "@utils/gitlab";
import { getSourceDataFromEnv, getTestRepoInfoFromEnv } from "@utils/source";
import { gitTest as test } from "@web/fixtures/git.fixture";
import { chooseConflictVersion, closeConflictPanel, conflictPanel } from "@web/pom/conflict-panel.pom";
import { hookCatalogPage } from "@web/utils/hookPages";
import { ARTICLE, ARTICLE_TITLE, prepareLinkedCatalog, remoteCatalogUrl } from "../catalog-setup";

test.use({ isolated: false });

const BRANCH = "feature-mr";
const MINE = "The release ships on Friday.";
const MASTER = "The release ships on Monday.";

const openMergeRequest = async (page: Page) => {
	const merge = page.getByRole("button", { name: "Merge branches" });
	if (!(await merge.isVisible())) await page.getByRole("button", { exact: true, name: "Merge Request" }).click();
	await expect(merge).toBeVisible({ timeout: GIT_CALL });
};

const closeMergeRequest = async (page: Page) => {
	await page.getByRole("button", { exact: true, name: "Merge Request" }).click();
	await expect(page.getByRole("button", { name: "Merge branches" })).toBeHidden();
};

const mergeTheRequest = async (page: Page) => {
	await openMergeRequest(page);
	await expect(page.getByRole("button", { name: "Merge branches" })).toBeEnabled({ timeout: GIT_CALL });
	await page.getByRole("button", { name: "Merge branches" }).click();
	await page.getByRole("button", { exact: true, name: "Merge" }).click();
};

const article = (body: string) => `---\ntitle: ${ARTICLE_TITLE}\n---\n\n${body}\n`;

/**
 * Two people branch off master; one merges first, the other's merge request then runs into a conflict.
 * The error names the way out, and following it ends in the request merged.
 */
test("a merge request that runs into a conflict is resolved the way its error says", async ({
	catalogPage,
	sharedPage,
	basePage,
	startUrl,
}, testInfo) => {
	test.setTimeout(6 * 60_000);
	const page = await hookCatalogPage({ sharedPage, basePage, startUrl }, testInfo);
	const catalogName = nextTempRepoName(testInfo.workerIndex);
	await prepareLinkedCatalog(page, sharedPage, { name: catalogName });
	const project = await getProject(`${getTestRepoInfoFromEnv().tempGroup}/${catalogName}`);
	const git = catalogPage.git();

	await test.step("my branch changes the article and asks to be merged into master", async () => {
		await createRemoteBranch(project.id, BRANCH);
		await commitToRemote(
			project.id,
			[{ action: "update", content: article(MINE), filePath: `${ARTICLE}.md` }],
			"e2e: my change on the branch",
			BRANCH,
		);
		await catalogPage.goto(remoteCatalogUrl(catalogName));
		await catalogPage.waitForLoad();
		await git.switchBranch(BRANCH);

		await git.createMergeRequest("master", [getSourceDataFromEnv().userEmail]);
		await git.publish("e2e: the merge request");

		await openMergeRequest(sharedPage);
		await sharedPage.getByText("(You)").click();
		await expect(sharedPage.getByRole("img", { name: "Approved" })).toBeVisible({ timeout: GIT_CALL });
		await git.publish("e2e: approved");
		await closeMergeRequest(sharedPage);
	});

	await test.step("master changes the same line before the request is merged", async () => {
		await commitToRemote(
			project.id,
			[{ action: "update", content: article(MASTER), filePath: `${ARTICLE}.md` }],
			"e2e: someone else's change merged first",
		);
	});

	await test.step("merging the request stops on the conflict and says what to do", async () => {
		await mergeTheRequest(sharedPage);

		const error = sharedPage.getByRole("dialog").filter({ hasText: "Merge conflict" });
		await expect(error).toBeVisible({ timeout: GIT_SYNC });
		await expect(error).toContainText(`switch to master, open the branch list and choose “Instant merge”`);
		await error.getByRole("button", { name: "Close" }).click();
		await closeMergeRequest(sharedPage);
		await git.assertCurrentBranch(BRANCH);
	});

	await test.step("following it, the conflict lands in my branch's article", async () => {
		await git.switchBranch("master");
		await git.mergeCurrentInto(BRANCH);
		await git.assertCurrentBranch(BRANCH, GIT_SYNC);

		await catalogPage.goto(remoteCatalogUrl(catalogName, ARTICLE, BRANCH));
		await catalogPage.waitForLoad();
		await sharedPage.getByRole("button", { exact: true, name: "Conflict" }).first().click();
		await chooseConflictVersion(conflictPanel(sharedPage), "mine");
		await closeConflictPanel(sharedPage);
		await git.publish("e2e: the conflict answered");
	});

	await test.step("the request merges now, with my answer on master", async () => {
		await mergeTheRequest(sharedPage);

		await expect.poll(() => readRemoteFile(project.id, `${ARTICLE}.md`), { timeout: GIT_PUBLISH }).toContain(MINE);
		await expect(sharedPage.getByRole("dialog").filter({ hasText: "Merge conflict" })).toBeHidden({
			timeout: GIT_UI,
		});
	});
});
