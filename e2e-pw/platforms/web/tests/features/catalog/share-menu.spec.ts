import { expect } from "@playwright/test";
import { catalogTest as test } from "@web/fixtures/catalog.fixture";
import type { FileTree } from "@web/utils";

/** Runnable only because `NO_PRINT` (base.fixture) stops the PDF export just before `window.print()`. */
test.use({
	startUrl: "/share-menu/section",
	files: {
		"share-menu": {
			".doc-root.yml": "title: Share menu\n",
			"outside.md": "---\ntitle: Outside\n---\n\nText outside the section.\n",
			section: {
				"_index.md": "---\ntitle: Section\n---\n\nSection intro.\n",
				"child.md": "---\ntitle: Child\n---\n\nText of the child article.\n",
			},
		} satisfies FileTree,
	},
});

test.describe("Share, catalog access and export entries in action menus", () => {
	test("does not offer sharing or export in the catalog menu", async ({ catalogPage }) => {
		const actions = await catalogPage.getCatalogActions();
		await actions.open();
		const titles = (await actions.getItems()).map((item) => item.title);
		expect(titles).not.toEqual(expect.arrayContaining(["Share catalog", "Export", "Configure permissions"]));
	});

	test("does not offer sharing or export in a tree item menu", async ({ catalogPage }) => {
		const actions = await catalogPage.getArticleActions("Outside");
		await actions.open();
		const titles = (await actions.getItems()).map((item) => item.title);
		expect(titles).not.toEqual(expect.arrayContaining(["Share article", "Export"]));
	});
});
