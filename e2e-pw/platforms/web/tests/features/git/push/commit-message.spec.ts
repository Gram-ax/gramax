import { expect } from "@playwright/test";
import { GIT_CALL } from "@utils/budgets";
import { type GitlabProject, getProject, nextTempRepoName, readRemoteCommitTitle } from "@utils/gitlab";
import { getTestRepoInfoFromEnv } from "@utils/source";
import { gitTest as test } from "@web/fixtures/git.fixture";
import { ArticleEditorPom } from "@web/pom/editor.pom";
import { hookCatalogPage } from "@web/utils/hookPages";
import { ARTICLE_TITLE, prepareLinkedCatalog, remoteCatalogUrl } from "../catalog-setup";

test.use({ isolated: false });
test.describe.configure({ mode: "serial" });

const TYPED_MESSAGE = "e2e: typed in advanced mode";

let catalogName: string;
let project: GitlabProject;

test.describe("commit message box in the publish tab", () => {
	test.beforeAll(async ({ sharedPage, basePage, startUrl }, testInfo) => {
		const catalogPage = await hookCatalogPage({ sharedPage, basePage, startUrl }, testInfo);
		const tempRepoName = nextTempRepoName(testInfo.workerIndex);
		catalogName = tempRepoName;
		await prepareLinkedCatalog(catalogPage, sharedPage, { name: catalogName });
		project = await getProject(`${getTestRepoInfoFromEnv().tempGroup}/${catalogName}`);

		const git = catalogPage.git();
		await git.assertNothingToPublish();
		await git.closePublish();
	});

	test("outside advanced mode the box is absent and the offered message is published", async ({ catalogPage }) => {
		await catalogPage.goto(remoteCatalogUrl(catalogName));
		await new ArticleEditorPom(catalogPage).rewrite("Published with the offered message");

		const git = catalogPage.git();
		await git.openPublish();
		await expect(git.publishTab.getByText(ARTICLE_TITLE, { exact: true })).toBeVisible({ timeout: GIT_CALL });
		await git.setDiffExtendedMode(false);
		await expect(git.commitMessageInput).toBeHidden();

		await git.publish();

		expect(await readRemoteCommitTitle(project.id)).toBe(`Update article "${ARTICLE_TITLE}"`);
	});

	test("a message typed in advanced mode is published after the mode is switched off", async ({ catalogPage }) => {
		await catalogPage.goto(remoteCatalogUrl(catalogName));
		await new ArticleEditorPom(catalogPage).rewrite("Published with a typed message");

		const git = catalogPage.git();
		await git.openPublish();
		await git.setDiffExtendedMode(true);
		await expect(git.commitMessageInput).toBeEnabled({ timeout: GIT_CALL });
		await git.commitMessageInput.fill(TYPED_MESSAGE);
		await git.setDiffExtendedMode(false);
		await expect(git.commitMessageInput).toBeHidden();

		await git.publish();

		expect(await readRemoteCommitTitle(project.id)).toBe(TYPED_MESSAGE);
	});
});
