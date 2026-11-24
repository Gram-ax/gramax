import { expect } from "@playwright/test";
import { GIT_PUBLISH, GIT_UI } from "@utils/budgets";
import { commitToRemote, createRemoteBranch, getProject, nextTempRepoName } from "@utils/gitlab";
import { getTestRepoInfoFromEnv } from "@utils/source";
import { gitTest as test } from "@web/fixtures/git.fixture";
import { conflictPanel, conflictVersion } from "@web/pom/conflict-panel.pom";
import { hookCatalogPage } from "@web/utils/hookPages";
import { ARTICLE, ARTICLE_TITLE, prepareLinkedCatalog, remoteCatalogUrl } from "../catalog-setup";

test.use({ isolated: false });
test.describe.configure({ mode: "serial" });

const BRANCH = "dev-del";
const MASTER_TEXT = "Changed on master while the branch deleted the file";

let catalogName: string;

test.describe("merge a branch that deleted a changed file", () => {
	// Both sides of the conflict are committed straight to the remote: publishing from the UI is push/*'s subject, not this file's.
	test.beforeAll(async ({ sharedPage, basePage, startUrl }, testInfo) => {
		const catalogPage = await hookCatalogPage({ sharedPage, basePage, startUrl }, testInfo);
		catalogName = nextTempRepoName(testInfo.workerIndex);
		await prepareLinkedCatalog(catalogPage, sharedPage, { name: catalogName });
		const project = await getProject(`${getTestRepoInfoFromEnv().tempGroup}/${catalogName}`);

		await createRemoteBranch(project.id, BRANCH);
		await commitToRemote(
			project.id,
			[{ action: "delete", filePath: `${ARTICLE}.md` }],
			"e2e: delete the article on the branch",
			BRANCH,
		);
		await commitToRemote(
			project.id,
			[
				{
					action: "update",
					filePath: `${ARTICLE}.md`,
					content: `---\ntitle: ${ARTICLE_TITLE}\n---\n\n${MASTER_TEXT}\n`,
				},
			],
			"e2e: change the article on master",
		);

		// A clean checkout pulls the branch it lands on, so going there and back brings both sides into the app.
		const git = catalogPage.git();
		await git.switchBranch(BRANCH);
		await git.switchBranch("master");
		expect(await catalogPage.readFile(`${catalogName}/${ARTICLE}.md`)).toContain(MASTER_TEXT);
	});

	test("merging brings the article back with the decision on it", async ({ catalogPage, sharedPage }) => {
		await catalogPage.goto(remoteCatalogUrl(catalogName));

		const git = catalogPage.git();
		await git.assertCurrentBranch("master");

		await git.mergeCurrentInto(BRANCH);
		await catalogPage.waitForLoad();
		await expect(git.conflictResolver).toBeHidden();

		await sharedPage
			.getByRole("navigation", { name: "Catalog navigation" })
			.getByRole("button", { name: ARTICLE_TITLE })
			.click();

		const stripe = sharedPage.getByRole("button", { exact: true, name: "Conflict" });
		await expect(stripe.first()).toBeVisible({ timeout: GIT_PUBLISH });
		await stripe.first().click();

		const popover = conflictPanel(sharedPage);
		await expect(
			popover.getByRole("heading", { name: "Conflict: you deleted the article, the other version changed it" }),
		).toBeVisible({ timeout: GIT_UI });
		await conflictVersion(popover, "incoming").click();
		await expect(stripe.first()).toBeHidden({ timeout: GIT_UI });
	});

	// Decided in the article, the merge still waits for its commit: no file reads as conflicted, and the
	// branch panel has to refuse here instead of the server answering with an error.
	test("the open merge keeps the reader on its branch", async ({ catalogPage, sharedPage }) => {
		await catalogPage.goto(remoteCatalogUrl(catalogName, undefined, BRANCH));
		const git = catalogPage.git();
		await git.assertCurrentBranch(BRANCH);

		await git.startCheckout("master");
		await expect(sharedPage.getByText("Catalog has unresolved conflicts")).toBeVisible({ timeout: GIT_UI });
		await git.assertCurrentBranch(BRANCH);
	});

	test("the resolved article is back on the merged branch", async ({ catalogPage }) => {
		await catalogPage.goto(remoteCatalogUrl(catalogName, undefined, BRANCH));

		const git = catalogPage.git();
		await git.assertCurrentBranch(BRANCH);

		const content = await catalogPage.currentArticleContent();
		expect(content.md).toContain(MASTER_TEXT);
	});
});
