import { expect } from "@playwright/test";
import { GIT_SYNC } from "@utils/budgets";
import { navItem } from "@utils/catalogTree";
import { commitToRemote, getProject } from "@utils/gitlab";
import { getTestRepoInfoFromEnv } from "@utils/source";
import { gitTest as test } from "@web/fixtures/git.fixture";
import type CatalogPage from "@web/pom/catalog.page";
import { ARTICLE, ARTICLE_TITLE, catalogFiles, prepareLinkedCatalog } from "./catalog-setup";

// A colleague publishes while the catalog is open here. Opening the catalog pulls on its own, so the
// incoming changes only wait on the sync button when they arrive later: the next article opened in the
// app counts them, and for someone who has not opted out the hint shows up over the button.

const OTHER_TITLE = "Other";

const catalogWithTwoArticles = (name: string) =>
	catalogFiles(name, { "other.md": `---\ntitle: ${OTHER_TITLE}\n---\n\nOther text\n` });

const publishColleagueEdit = async (tempRepoName: string, text: string) => {
	const project = await getProject(`${getTestRepoInfoFromEnv().tempGroup}/${tempRepoName}`);
	await commitToRemote(
		project.id,
		[{ action: "update", filePath: `${ARTICLE}.md`, content: `---\ntitle: ${ARTICLE_TITLE}\n---\n\n${text}\n` }],
		"e2e: a colleague's edit",
	);
};

/**
 * Opens the linked catalog and lets the pull that opening runs on its own finish: a colleague's commit
 * landing before that would be pulled at once and never wait on the sync button.
 */
const openSettledCatalog = async (catalogPage: CatalogPage, tempRepoName: string) => {
	await prepareLinkedCatalog(catalogPage, catalogPage.raw, {
		name: tempRepoName,
		files: catalogWithTwoArticles(tempRepoName),
	});
	await catalogPage.git().sync();
};

const syncHint = (catalogPage: CatalogPage) =>
	catalogPage.raw.getByRole("dialog", { name: "New incoming changes available" });

test.describe("Sync hint about incoming changes", () => {
	test.beforeEach(async ({ sharedPage }) => {
		// Start with hints enabled, even if the existing-user migration would dismiss them.
		await sharedPage.evaluate(() =>
			localStorage.setItem("hints", JSON.stringify({ state: { dismissed: [] }, version: 1 })),
		);
	});

	test("appears over the sync button and goes away with the sync it asks for", async ({
		catalogPage,
		sharedPage,
		tempRepoName,
	}) => {
		await openSettledCatalog(catalogPage, tempRepoName);
		await publishColleagueEdit(tempRepoName, "An edit a colleague has just published");
		await navItem(sharedPage, OTHER_TITLE).click();

		const hint = syncHint(catalogPage);
		await expect(hint).toBeVisible({ timeout: GIT_SYNC });
		await expect(hint.getByText("Synchronize the catalog to get changes from other users")).toBeVisible();

		const git = catalogPage.git();
		await git.sync();

		await expect(hint).toBeHidden();
		await expect(git.syncTrigger).not.toContainText("1");
	});

	test("stays away after a reload once «Do not show again» is ticked", async ({
		catalogPage,
		sharedPage,
		tempRepoName,
	}) => {
		await openSettledCatalog(catalogPage, tempRepoName);
		await publishColleagueEdit(tempRepoName, "A first edit of a colleague");
		await navItem(sharedPage, OTHER_TITLE).click();

		const hint = syncHint(catalogPage);
		await expect(hint).toBeVisible({ timeout: GIT_SYNC });
		await hint.getByRole("checkbox", { name: "Do not show again" }).click();
		await hint.getByRole("button", { name: "Okay" }).click();
		await expect(hint).toBeHidden();

		await sharedPage.reload();
		await catalogPage.waitForLoad();
		const git = catalogPage.git();
		await git.sync();
		await publishColleagueEdit(tempRepoName, "A second edit of a colleague");
		await navItem(sharedPage, ARTICLE_TITLE).click();

		await expect(git.syncTrigger).toContainText("1", { timeout: GIT_SYNC });
		await expect(hint).toBeHidden();
	});
});
