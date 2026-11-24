import { expect } from "@playwright/test";
import { getSourceDataFromEnv, getTestRepoInfoFromEnv } from "@utils/source";
import { catalogTest as test } from "@web/fixtures/catalog.fixture";
import { ClonePom } from "@web/pom/clone.pom";
import { hookCatalogPage } from "@web/utils/hookPages";

const source = getSourceDataFromEnv();
const repo = getTestRepoInfoFromEnv();

const catalogTitle = "Автотест";
const articlePath = "catalog/category/FirstLevel/SecondLevel/ThirdLevel/ThirdLevelArticle2";
// The first words of that article in the test repository.
const ARTICLE_TEXT = "Ссылка на статью";

// Both address shapes must reach the same article of a cloned catalog:
// the short legacy one, and the storage-qualified one whose branch segment may be stale.
// Isolated by hand: the hook below wipes the workspace the way `reset` does before an isolated file's
// first test, and `reset` then leaves the clone alone.
test.use({ source: "env", startUrl: "/", isolated: false });

test.describe.configure({ mode: "serial" });

test.describe("legacy article urls", () => {
	test.beforeAll(async ({ freshWorkspace, sharedPage, basePage, startUrl }, testInfo) => {
		test.setTimeout(testInfo.timeout * 3);
		await freshWorkspace();
		const catalogPage = await hookCatalogPage({ sharedPage, basePage, startUrl }, testInfo);

		const clone = new ClonePom(catalogPage);
		await clone.cloneCatalog({
			storage: source.domain,
			group: repo.group,
			repo: repo.testRepo,
		});
		await clone.openCatalog(catalogTitle);

		await expect(sharedPage).toHaveURL(new RegExp(`/${repo.testRepo}/master/-`));
	});

	test("the short legacy url opens the article", async ({ catalogPage }) => {
		await catalogPage.goto(`/${repo.testRepo}/${articlePath}`);

		await expect(catalogPage.raw.getByText(ARTICLE_TEXT)).toBeVisible();
	});

	test("a branch that does not exist resolves to the catalog's real branch", async ({ catalogPage, sharedPage }) => {
		const group = encodeURIComponent(repo.group);
		await catalogPage.goto(`/${repo.host}/${group}/${repo.testRepo}/not-dev-branch/-/${articlePath}`);

		await expect(sharedPage).toHaveURL(new RegExp(`/${repo.testRepo}/master/-/${articlePath}$`));
		await expect(catalogPage.raw.getByText("There is nothing at")).toBeHidden();
	});
});
