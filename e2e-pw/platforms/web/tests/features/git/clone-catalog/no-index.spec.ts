import { expect } from "@playwright/test";
import { getSourceDataFromEnv, getTestRepoInfoFromEnv } from "@utils/source";
import { catalogTest as test } from "@web/fixtures/catalog.fixture";
import { ClonePom } from "@web/pom/clone.pom";
import { hookCatalogPage } from "@web/utils/hookPages";

const source = getSourceDataFromEnv();
const repo = getTestRepoInfoFromEnv();

const catalogTitle = "No Index";

// A catalog whose folders have no `_index.md`: the folders still open as sections and link to their
// articles. How an H1 becomes a title is `features/article/h1-title.spec.ts` — the articles here keep
// their titles in the frontmatter already.
// Isolated by hand: the hook below wipes the workspace the way `reset` does before an isolated file's
// first test, and `reset` then leaves the clone alone.
test.use({ source: "env", startUrl: "/", isolated: false });

test.describe.configure({ mode: "serial" });

const catalogUrl = (path = "") =>
	`/${repo.host}/${encodeURIComponent(repo.group)}/${repo.testRepoNoIndex}/master/-${path}`;

test.describe("no-index catalog", () => {
	test.beforeAll(async ({ freshWorkspace, sharedPage, basePage, startUrl }, testInfo) => {
		test.setTimeout(testInfo.timeout * 3);
		await freshWorkspace();
		const catalogPage = await hookCatalogPage({ sharedPage, basePage, startUrl }, testInfo);

		const clone = new ClonePom(catalogPage);
		await clone.cloneCatalog({
			storage: source.domain,
			group: repo.group,
			repo: repo.testRepoNoIndex,
		});
		await clone.openCatalog(catalogTitle);

		await expect(sharedPage).toHaveURL(new RegExp(`/${repo.testRepoNoIndex}/master/-`));
	});

	test("sections and articles link to each other without an index", async ({ catalogPage, sharedPage }) => {
		await catalogPage.goto(catalogUrl());

		await test.step("Article H1 links to the category section", async () => {
			await catalogPage.navItem("category").click();

			await expect(sharedPage).toHaveURL(new RegExp(`/${repo.testRepoNoIndex}/master/-/category$`));
		});

		await test.step("the category section links back to Article H1", async () => {
			await catalogPage.navItem("Article H1").click();

			await expect(sharedPage).toHaveURL(new RegExp(`/${repo.testRepoNoIndex}/master/-/article$`));
		});

		await test.step("Article H1 links to the nested inner-category", async () => {
			await catalogPage.navItem("inner-category").click();

			await expect(sharedPage).toHaveURL(
				new RegExp(`/${repo.testRepoNoIndex}/master/-/category/inner-category$`),
			);
		});
	});
});
