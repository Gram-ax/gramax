import { expect } from "@playwright/test";
import {
	type GitlabProject,
	getProject,
	listRemoteCommits,
	nextTempRepoName,
	readRemoteCommitPaths,
} from "@utils/gitlab";
import { getTestRepoInfoFromEnv } from "@utils/source";
import { gitTest as test } from "@web/fixtures/git.fixture";
import { ArticleEditorPom } from "@web/pom/editor.pom";
import { hookCatalogPage } from "@web/utils/hookPages";
import { ARTICLE, prepareLinkedCatalog, remoteCatalogUrl } from "../catalog-setup";

test.use({ isolated: false });
test.describe.configure({ mode: "serial" });

const PUBLISH_MESSAGE = "e2e: publish an article with a diagram";

let catalogName: string;
let project: GitlabProject;

/**
 * A diagram made in the editor used to be a second file beside the article, and this file used to
 * check that the two published together. The source now lives in the article itself, so what is
 * worth checking is the opposite: that publishing an article with a diagram pushes one file and not
 * two, and that nothing is left behind waiting for a second commit.
 */
test.describe("publish an article that holds a diagram", () => {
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

	// The commit holding the article alone also says the publish tab listed nothing beside it.
	test("an article with a mermaid diagram is published in one commit of one file", async ({
		catalogPage,
		sharedPage,
	}) => {
		await catalogPage.goto(remoteCatalogUrl(catalogName));

		await test.step("a mermaid diagram is written into the article, not into a file beside it", async () => {
			const editor = new ArticleEditorPom(catalogPage);
			await editor.setMarkdown("(*)");
			await editor.focus();

			await editor.clickToolbar("semiBlocks");
			await sharedPage.getByRole("menuitemradio", { name: "Mermaid" }).click();

			await expect(sharedPage.getByRole("figure", { name: "Diagram" }).first()).toBeVisible();
			await editor.assertMarkdownContains(/```mermaid/);
		});

		await test.step("publishing pushes the article in one commit", async () => {
			const commitsBefore = await listRemoteCommits(project.id);

			const git = catalogPage.git();
			await git.publish(PUBLISH_MESSAGE);

			await git.assertNothingToPublish();

			const [published, ...rest] = await listRemoteCommits(project.id);
			expect.soft(rest, "the publish adds one commit on top of what the remote had").toEqual(commitsBefore);
			expect.soft(published.title).toBe(PUBLISH_MESSAGE);
			expect.soft(await readRemoteCommitPaths(project.id, published.id)).toEqual([`${ARTICLE}.md`]);
		});
	});
});
