import { expect } from "@playwright/test";
import { GIT_CALL } from "@utils/budgets";
import { nextTempRepoName } from "@utils/gitlab";
import { gitTest as test } from "@web/fixtures/git.fixture";
import { hookCatalogPage } from "@web/utils/hookPages";
import { prepareLinkedCatalog } from "../catalog-setup";

test.use({ isolated: false });

test.describe("Scheduled publication without Gramax Enterprise Server", () => {
	test("a merge request offers no scheduling over the merge button", async ({
		sharedPage,
		basePage,
		startUrl,
	}, testInfo) => {
		const catalogPage = await hookCatalogPage({ sharedPage, basePage, startUrl }, testInfo);
		const catalogName = nextTempRepoName(testInfo.workerIndex);
		await prepareLinkedCatalog(catalogPage, sharedPage, { name: catalogName });

		const git = catalogPage.git();
		await git.createBranch("scheduled");
		await git.createMergeRequestWithCommitAuthor("master");

		// The panel stays closed after the request is created: its button opens it.
		await sharedPage.getByRole("button", { name: "Merge Request" }).click();
		const panel = sharedPage.getByRole("dialog", { name: "Merge Request", exact: true });
		await expect(panel.getByRole("button", { name: "Merge branches", exact: true })).toBeVisible({
			timeout: GIT_CALL,
		});
		await expect(panel.getByRole("checkbox", { name: "Scheduled publication" })).toHaveCount(0);
	});
});
