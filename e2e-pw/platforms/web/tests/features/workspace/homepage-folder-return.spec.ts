import { expect, type Page } from "@playwright/test";
import { homeTest } from "@web/fixtures/home.fixture";
import type { HomePage } from "@web/pom/home.page";

const catalogFiles = (title: string) => ({
	"doc-root.yml": `title: ${title}\n`,
	"index.md": `---\ntitle: ${title}\n---\n\n${title} body`,
});

// A section (`docs`) holding a catalog and a folder (`guides`), plus a root catalog and a root folder
// (`misc`) that land in the "uncategorized" group.
const workspaceYaml = `name: Folder return workspace
layout:
  items:
    - type: section
      id: docs
      title: Documentation
      view: section
      items:
        - type: catalog
          name: alpha
        - type: section
          id: guides
          title: Guides
          view: folder
          items:
            - type: catalog
              name: guide-1
            - type: catalog
              name: guide-2
    - type: catalog
      name: root-1
    - type: section
      id: misc
      title: Misc
      view: folder
      items:
        - type: catalog
          name: misc-1
`;

homeTest.use({
	isolated: true,
	files: {
		"workspace.yaml": workspaceYaml,
		alpha: catalogFiles("Alpha"),
		"guide-1": catalogFiles("Guide 1"),
		"guide-2": catalogFiles("Guide 2"),
		"root-1": catalogFiles("Root 1"),
		"misc-1": catalogFiles("Misc 1"),
	},
});

// A card's name carries its status badge ("Guide 1 Catalog is not published yet"), so match the title as a whole word.
const catalogButton = (page: Page, title: string) => page.getByRole("button", { name: new RegExp(`^${title}(\\s|$)`) });
const folderTitleText = (page: Page, title: string) => page.getByText(title, { exact: true });
const backButton = (page: Page) => page.getByRole("button", { name: "Back", exact: true });
const homeButton = (page: Page) => page.getByRole("button", { name: "Home", exact: true });
const collapsedToolbarHomeLink = (page: Page) =>
	page.getByRole("toolbar").getByRole("link", { name: "Home", exact: true });

type FolderScreen = { label: string; path: string };

const GUIDES: FolderScreen = { label: "Guides", path: "/home/docs/guides" };
const MISC: FolderScreen = { label: "Misc", path: "/home/misc" };

const openFolder = async (page: Page, homePage: HomePage, { label, path }: FolderScreen) => {
	await folderTitleText(page, label).click();
	await homePage.assertUrl(path);
	await expect(backButton(page)).toBeVisible();
};

const openCatalog = async (page: Page, title: string) => {
	await catalogButton(page, title).click();
	await expect(page.getByText(`${title} body`)).toBeVisible();
};

const FOLDERS = [
	{ place: "section", folder: GUIDES, catalogTitle: "Guide 1" },
	{ place: "uncategorized", folder: MISC, catalogTitle: "Misc 1" },
] as const;

homeTest.describe("Home button in a catalog", () => {
	for (const { place, folder, catalogTitle } of FOLDERS) {
		homeTest(`returns to the ${place} folder the catalog was opened from`, async ({ homePage, sharedPage }) => {
			await openFolder(sharedPage, homePage, folder);
			await openCatalog(sharedPage, catalogTitle);

			await homeButton(sharedPage).click();
			await homePage.assertUrl(folder.path);
			await expect(backButton(sharedPage)).toBeVisible();
			await expect(catalogButton(sharedPage, catalogTitle)).toBeVisible();
			await expect(catalogButton(sharedPage, "Root 1")).toBeHidden();
		});
	}

	homeTest("goes back from the returned folder to the root", async ({ homePage, sharedPage }) => {
		await openFolder(sharedPage, homePage, GUIDES);
		await openCatalog(sharedPage, "Guide 1");
		await homeButton(sharedPage).click();
		await homePage.assertUrl(GUIDES.path);

		await backButton(sharedPage).click();
		await homePage.assertUrl("/");
		await expect(folderTitleText(sharedPage, "Guides")).toBeVisible();
		await expect(backButton(sharedPage)).toBeHidden();
	});

	homeTest(
		"returns to the root when the folder was left before opening a catalog",
		async ({ homePage, sharedPage }) => {
			await openFolder(sharedPage, homePage, GUIDES);
			await backButton(sharedPage).click();
			await homePage.assertUrl("/");
			await openCatalog(sharedPage, "Root 1");

			await homeButton(sharedPage).click();
			await homePage.assertUrl("/");
			await expect(folderTitleText(sharedPage, "Guides")).toBeVisible();
		},
	);

	homeTest("returns to the root after a reload in the catalog", async ({ homePage, sharedPage }) => {
		await openFolder(sharedPage, homePage, GUIDES);
		await openCatalog(sharedPage, "Guide 1");

		await sharedPage.reload();
		await expect(sharedPage.getByText("Guide 1 body")).toBeVisible();

		await homeButton(sharedPage).click();
		await homePage.assertUrl("/");
		await expect(folderTitleText(sharedPage, "Guides")).toBeVisible();
	});

	homeTest("collapsed sidebar home link returns to the folder", async ({ homePage, sharedPage }) => {
		await openFolder(sharedPage, homePage, GUIDES);
		await openCatalog(sharedPage, "Guide 1");

		await sharedPage.getByRole("button", { name: "Collapse sidebar", exact: true }).click();
		await expect(homeButton(sharedPage), "top-bar home button leaves with the expanded sidebar").toBeHidden();

		await collapsedToolbarHomeLink(sharedPage).click();
		await homePage.assertUrl(GUIDES.path);
		await expect(catalogButton(sharedPage, "Guide 1")).toBeVisible();
	});
});
