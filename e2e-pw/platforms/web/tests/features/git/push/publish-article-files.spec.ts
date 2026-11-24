import { expect } from "@playwright/test";
import { GIT_CALL } from "@utils/budgets";
import { nextTempRepoName } from "@utils/gitlab";
import { gitTest as test } from "@web/fixtures/git.fixture";
import { ArticleEditorPom } from "@web/pom/editor.pom";
import { hookCatalogPage } from "@web/utils/hookPages";
import { ARTICLE_TEXT, ARTICLE_TITLE, prepareLinkedCatalog, remoteCatalogUrl } from "../catalog-setup";

test.use({ isolated: false });
test.describe.configure({ mode: "serial" });

const FILE = "clip.webm";

let catalogName: string;

/** The seed article lies in the catalog root, so its files are one level deep — as deep as files of no article. */
test.describe("publish tab lists an article without its files out of advanced mode", () => {
	test.beforeAll(async ({ sharedPage, basePage, startUrl }, testInfo) => {
		const catalogPage = await hookCatalogPage({ sharedPage, basePage, startUrl }, testInfo);
		catalogName = nextTempRepoName(testInfo.workerIndex);
		await prepareLinkedCatalog(catalogPage, sharedPage, { name: catalogName });

		const git = catalogPage.git();
		await git.assertNothingToPublish();
		await git.closePublish();

		await catalogPage.createFileTree(sharedPage, { [catalogName]: { [FILE]: [0x1a, 0x45, 0xdf, 0xa3] } });

		// `setMarkdown` writes behind the command layer; the edit through the editor after it tells the git index.
		const editor = new ArticleEditorPom(catalogPage);
		await editor.setMarkdown(`${ARTICLE_TEXT}\n\n[${FILE}](./${FILE})\n\n${ARTICLE_TEXT}`);
		await editor.rewrite(`Links ${FILE}`);
	});

	test("the file is a row of its own in advanced mode only", async ({ catalogPage }) => {
		await catalogPage.goto(remoteCatalogUrl(catalogName));

		const git = catalogPage.git();
		await git.openPublish();
		const article = git.publishTab.getByText(ARTICLE_TITLE, { exact: true });
		const file = git.publishTab.getByText(FILE, { exact: true });
		await expect(article).toBeVisible({ timeout: GIT_CALL });

		const wasAdvanced = await git.setDiffExtendedMode(false);
		try {
			await expect(article).toBeVisible();
			await expect(file).toHaveCount(0);

			await git.setDiffExtendedMode(true);
			await expect(file).toBeVisible();
		} finally {
			await git.setDiffExtendedMode(wasAdvanced);
		}
	});
});
