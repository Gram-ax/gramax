import { expect } from "@playwright/test";
import { GIT_CALL } from "@utils/budgets";
import { nextTempRepoName } from "@utils/gitlab";
import { gitTest as test } from "@web/fixtures/git.fixture";
import { ArticleEditorPom } from "@web/pom/editor.pom";
import { hookCatalogPage } from "@web/utils/hookPages";
import { ARTICLE_TITLE, catalogFiles, prepareLinkedCatalog, remoteCatalogUrl } from "../catalog-setup";

const IMAGE_FIXTURE = new URL("../../../editor/content-block/data/img.png", import.meta.url);

test.use({ isolated: false });
test.describe.configure({ mode: "serial" });

let catalogName: string;

/**
 * Gramax stages every file it writes. Those writes used to bypass `.gitignore`, so an image the
 * catalog ignores showed up in the publish tab and was pushed with the article.
 */
test.describe("publish a catalog that ignores images", () => {
	test.beforeAll(async ({ sharedPage, basePage, startUrl }, testInfo) => {
		const catalogPage = await hookCatalogPage({ sharedPage, basePage, startUrl }, testInfo);
		const tempRepoName = nextTempRepoName(testInfo.workerIndex);
		catalogName = tempRepoName;
		await prepareLinkedCatalog(catalogPage, sharedPage, {
			name: catalogName,
			files: catalogFiles(catalogName, { ".gitignore": "*.webp\n" }),
		});

		const git = catalogPage.git();
		await git.assertNothingToPublish();
		await git.closePublish();
	});

	test("a pasted image the catalog ignores stays out of the publish tab", async ({ catalogPage, sharedPage }) => {
		await catalogPage.goto(remoteCatalogUrl(catalogName));

		await test.step("a pasted image is written beside the article", async () => {
			const editor = new ArticleEditorPom(catalogPage);
			await editor.setMarkdown("(*)");
			await editor.focus();

			await catalogPage.copyFileToClipboard(IMAGE_FIXTURE);
			await editor.press("ControlOrMeta+V");

			await expect(sharedPage.getByTestId("image")).toHaveCount(1);
			await editor.forceSave();
			await editor.assertMarkdownContains(/\.webp/);
		});

		await test.step("the publish tab lists the article and not the ignored image", async () => {
			const git = catalogPage.git();
			await git.openPublish();

			await expect(git.publishTab.getByText(ARTICLE_TITLE, { exact: true })).toBeVisible({ timeout: GIT_CALL });

			await git.setDiffExtendedMode(true);
			await expect(git.publishTab.getByText(/\.webp/)).toHaveCount(0);
		});
	});
});
