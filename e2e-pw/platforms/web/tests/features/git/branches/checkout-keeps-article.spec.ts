import { expect } from "@playwright/test";
import { GIT_CALL } from "@utils/budgets";
import { commitToRemote, createRemoteBranch, type GitlabProject, getProject, nextTempRepoName } from "@utils/gitlab";
import { getTestRepoInfoFromEnv } from "@utils/source";
import { gitTest as test } from "@web/fixtures/git.fixture";
import type CatalogPage from "@web/pom/catalog.page";
import { hookCatalogPage } from "@web/utils/hookPages";
import { ARTICLE_TEXT, catalogFiles, prepareLinkedCatalog, remoteCatalogUrl } from "../catalog-setup";

test.use({ isolated: false });
test.describe.configure({ mode: "serial" });

// Sorts after the seed article, so landing on it can not be mistaken for landing on the first article.
const GUIDE = "zz-guide";
const GUIDE_TITLE = "Guide";
const GUIDE_TEXT = "The article the link points to";

const LOCAL_BRANCH = "local-dev";
const REMOTE_BRANCH = "remote-dev";
const BRANCH_WITHOUT_GUIDE = "no-guide";

let catalogName: string;
let project: GitlabProject;

const followLinkAndConfirm = async (catalogPage: CatalogPage, branch: string) => {
	// Let background sync finish before the navigation replaces its WASM worker.
	await expect
		.poll(() => catalogPage.page.evaluate(() => window.appBusy?.().counts.sync ?? 0), { timeout: GIT_CALL })
		.toBe(0);
	await catalogPage.goto(remoteCatalogUrl(catalogName, GUIDE, branch));

	const dialog = catalogPage.page.getByRole("alertdialog");
	await expect(dialog).toBeVisible({ timeout: GIT_CALL });
	await dialog.getByRole("button", { name: "Change and synchronize" }).click();
	await expect(dialog).toBeHidden({ timeout: GIT_CALL });

	await catalogPage.git().assertCurrentBranch(branch, GIT_CALL);
};

test.describe("a branch checkout keeps the open article", () => {
	test.beforeAll(async ({ sharedPage, basePage, startUrl }, testInfo) => {
		const catalogPage = await hookCatalogPage({ sharedPage, basePage, startUrl }, testInfo);
		const tempRepoName = nextTempRepoName(testInfo.workerIndex);
		catalogName = tempRepoName;
		await prepareLinkedCatalog(catalogPage, sharedPage, {
			name: catalogName,
			files: catalogFiles(catalogName, { [`${GUIDE}.md`]: `---\ntitle: ${GUIDE_TITLE}\n---\n\n${GUIDE_TEXT}\n` }),
		});
		project = await getProject(`${getTestRepoInfoFromEnv().tempGroup}/${catalogName}`);

		const git = catalogPage.git();
		await git.createBranch(LOCAL_BRANCH);
		await git.switchBranch("master");
		await git.assertCurrentBranch("master");

		// Created after the clone: the app knows neither of them until the checkout fetches them.
		await createRemoteBranch(project.id, REMOTE_BRANCH);
		await createRemoteBranch(project.id, BRANCH_WITHOUT_GUIDE);
		await commitToRemote(
			project.id,
			[{ action: "delete", filePath: `${GUIDE}.md` }],
			`Delete ${GUIDE}.md`,
			BRANCH_WITHOUT_GUIDE,
		);
	});

	// A test opens the catalog once; each step starts where the one before it left the app.
	test("a link opens the linked article on the branch it names", async ({ catalogPage }) => {
		await catalogPage.goto(remoteCatalogUrl(catalogName));

		await test.step("a link opens the linked article in a local branch", async () => {
			await followLinkAndConfirm(catalogPage, LOCAL_BRANCH);

			await expect(catalogPage.page).toHaveURL(new RegExp(`/${LOCAL_BRANCH}/-/${GUIDE}$`), { timeout: GIT_CALL });
			expect.soft((await catalogPage.currentArticleContent()).md).toContain(GUIDE_TEXT);
		});

		await test.step("a link opens the linked article in a branch that is not local yet", async () => {
			await followLinkAndConfirm(catalogPage, REMOTE_BRANCH);

			await expect(catalogPage.page).toHaveURL(new RegExp(`/${REMOTE_BRANCH}/-/${GUIDE}$`), {
				timeout: GIT_CALL,
			});
			expect.soft((await catalogPage.currentArticleContent()).md).toContain(GUIDE_TEXT);
		});

		await test.step("a link falls back to the catalog root when the branch has no such article", async () => {
			await followLinkAndConfirm(catalogPage, BRANCH_WITHOUT_GUIDE);

			await expect(catalogPage.page).not.toHaveURL(new RegExp(`/${GUIDE}$`), { timeout: GIT_CALL });
			await expect.soft(catalogPage.page.getByText("Article not found")).toHaveCount(0);
			expect.soft((await catalogPage.currentArticleContent()).md).toContain(ARTICLE_TEXT);
		});
	});

	test("the branch panel keeps the open article only when the branch has it", async ({ catalogPage }) => {
		await catalogPage.goto(remoteCatalogUrl(catalogName, undefined, BRANCH_WITHOUT_GUIDE));
		const git = catalogPage.git();

		await test.step("the branch panel keeps the open article when the branch has it", async () => {
			await git.switchBranch(REMOTE_BRANCH);
			await catalogPage.navItem(GUIDE_TITLE).click();
			await expect(catalogPage.page).toHaveURL(new RegExp(`/${REMOTE_BRANCH}/-/${GUIDE}$`), {
				timeout: GIT_CALL,
			});

			await git.switchBranch(LOCAL_BRANCH);

			await expect(catalogPage.page).toHaveURL(new RegExp(`/${LOCAL_BRANCH}/-/${GUIDE}$`), { timeout: GIT_CALL });
			expect.soft((await catalogPage.currentArticleContent()).md).toContain(GUIDE_TEXT);
		});

		await test.step("the branch panel falls back to the catalog root when the branch has no such article", async () => {
			await git.switchBranch(BRANCH_WITHOUT_GUIDE);

			await expect(catalogPage.page).not.toHaveURL(new RegExp(`/${GUIDE}$`), { timeout: GIT_CALL });
			await expect.soft(catalogPage.page.getByText("Article not found")).toHaveCount(0);
			expect.soft((await catalogPage.currentArticleContent()).md).toContain(ARTICLE_TEXT);
		});
	});
});
