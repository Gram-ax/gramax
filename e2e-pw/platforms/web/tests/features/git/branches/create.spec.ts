import { nextTempRepoName } from "@utils/gitlab";
import { gitTest as test } from "@web/fixtures/git.fixture";
import { hookCatalogPage } from "@web/utils/hookPages";
import { prepareLinkedCatalog, remoteCatalogUrl } from "../catalog-setup";

test.use({ isolated: false });
test.describe.configure({ mode: "serial" });

const BRANCH = "dev";

let catalogName: string;

test.describe("create a branch", () => {
	test.beforeAll(async ({ sharedPage, basePage, startUrl }, testInfo) => {
		const catalogPage = await hookCatalogPage({ sharedPage, basePage, startUrl }, testInfo);
		const tempRepoName = nextTempRepoName(testInfo.workerIndex);
		catalogName = tempRepoName;
		await prepareLinkedCatalog(catalogPage, sharedPage, { name: catalogName });

		await catalogPage.git().assertCurrentBranch("master");
	});

	test("a new branch is created and checked out", async ({ catalogPage }) => {
		await catalogPage.goto(remoteCatalogUrl(catalogName));

		const git = catalogPage.git();
		await git.createBranch(BRANCH);

		await git.assertCurrentBranch(BRANCH);
	});

	test("the new branch is listed next to master and goes away once deleted", async ({ catalogPage, sharedPage }) => {
		await catalogPage.goto(remoteCatalogUrl(catalogName, undefined, BRANCH));
		const git = catalogPage.git();

		await test.step("the new branch is listed next to master", async () => {
			await git.assertCurrentBranch(BRANCH);
			await git.assertBranchListed("master");

			await git.switchBranch("master");
			await git.assertBranchListed(BRANCH);
		});

		await test.step("nothing is left to publish after the checkout", async () => {
			await git.assertNothingToPublish();
			await git.closePublish();
		});

		await test.step("the branch disappears from the list once deleted", async () => {
			await git.deleteBranch(BRANCH);
			await git.assertBranchNotListed(BRANCH);
		});

		await test.step("the branch is still gone after a reload", async () => {
			// `goto` on the address already open does nothing, so the reload is made by hand.
			await sharedPage.reload();
			await catalogPage.waitForLoad();
			await git.assertCurrentBranch("master");
			await git.assertBranchNotListed(BRANCH);
		});
	});
});
