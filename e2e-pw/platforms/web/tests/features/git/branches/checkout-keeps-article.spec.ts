import { expect } from "@playwright/test";
import { GIT_CALL } from "@utils/budgets";
import { commitToRemote, createRemoteBranch, type GitlabProject, getProject } from "@utils/gitlab";
import { getTestRepoInfoFromEnv } from "@utils/source";
import { gitTest as test } from "@web/fixtures/git.fixture";
import type CatalogPage from "@web/pom/catalog.page";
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
	await catalogPage.goto(remoteCatalogUrl(catalogName, GUIDE, branch));

	const dialog = catalogPage.page.getByRole("alertdialog");
	await expect(dialog).toBeVisible({ timeout: GIT_CALL });
	await dialog.getByRole("button", { name: "Change and synchronize" }).click();
	await expect(dialog).toBeHidden({ timeout: GIT_CALL });

	await catalogPage.git().assertCurrentBranch(branch, GIT_CALL);
};

test.describe("a branch checkout keeps the open article", () => {
	test("links a catalog with two articles and prepares the branches", async ({
		catalogPage,
		sharedPage,
		tempRepoName,
	}) => {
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

	test("a link opens the linked article in a local branch", async ({ catalogPage }) => {
		await catalogPage.goto(remoteCatalogUrl(catalogName));
		await followLinkAndConfirm(catalogPage, LOCAL_BRANCH);

		await expect(catalogPage.page).toHaveURL(new RegExp(`/${LOCAL_BRANCH}/-/${GUIDE}$`), { timeout: GIT_CALL });
		expect((await catalogPage.currentArticleContent()).md).toContain(GUIDE_TEXT);
	});

	test("a link opens the linked article in a branch that is not local yet", async ({ catalogPage }) => {
		await catalogPage.goto(remoteCatalogUrl(catalogName, undefined, LOCAL_BRANCH));
		await followLinkAndConfirm(catalogPage, REMOTE_BRANCH);

		await expect(catalogPage.page).toHaveURL(new RegExp(`/${REMOTE_BRANCH}/-/${GUIDE}$`), { timeout: GIT_CALL });
		expect((await catalogPage.currentArticleContent()).md).toContain(GUIDE_TEXT);
	});

	test("a link falls back to the catalog root when the branch has no such article", async ({ catalogPage }) => {
		await catalogPage.goto(remoteCatalogUrl(catalogName, undefined, REMOTE_BRANCH));
		await followLinkAndConfirm(catalogPage, BRANCH_WITHOUT_GUIDE);

		await expect(catalogPage.page).not.toHaveURL(new RegExp(`/${GUIDE}$`), { timeout: GIT_CALL });
		await expect(catalogPage.page.getByText("Article not found")).toHaveCount(0);
		expect((await catalogPage.currentArticleContent()).md).toContain(ARTICLE_TEXT);
	});

	test("the branch panel keeps the open article when the branch has it", async ({ catalogPage }) => {
		await catalogPage.goto(remoteCatalogUrl(catalogName, undefined, BRANCH_WITHOUT_GUIDE));
		const git = catalogPage.git();
		await git.switchBranch(REMOTE_BRANCH);
		await catalogPage.navItem(GUIDE_TITLE).click();
		await expect(catalogPage.page).toHaveURL(new RegExp(`/${REMOTE_BRANCH}/-/${GUIDE}$`), { timeout: GIT_CALL });

		await git.switchBranch(LOCAL_BRANCH);

		await expect(catalogPage.page).toHaveURL(new RegExp(`/${LOCAL_BRANCH}/-/${GUIDE}$`), { timeout: GIT_CALL });
		expect((await catalogPage.currentArticleContent()).md).toContain(GUIDE_TEXT);
	});

	test("the branch panel falls back to the catalog root when the branch has no such article", async ({
		catalogPage,
	}) => {
		await catalogPage.goto(remoteCatalogUrl(catalogName, GUIDE, LOCAL_BRANCH));

		await catalogPage.git().switchBranch(BRANCH_WITHOUT_GUIDE);

		await expect(catalogPage.page).not.toHaveURL(new RegExp(`/${GUIDE}$`), { timeout: GIT_CALL });
		await expect(catalogPage.page.getByText("Article not found")).toHaveCount(0);
		expect((await catalogPage.currentArticleContent()).md).toContain(ARTICLE_TEXT);
	});
});
