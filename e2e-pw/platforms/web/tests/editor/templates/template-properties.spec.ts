import { evaluateOnApp } from "@utils/app";
import { catalogTest } from "@web/fixtures/catalog.fixture";
import { expect } from "playwright/test";

catalogTest.use({
	startUrl: "/template-properties/article",
	files: {
		"template-properties": {
			".doc-root.yaml": "title: Template properties\n",
			"article.md": "---\ntitle: Article\ntemplate: shared\n---\n\n",
		},
		"template-owner": {
			".doc-root.yaml":
				"title: Template owner\nproperties:\n  - id: shared-choice\n    name: Shared choice\n    type: Enum\n    values:\n      - First\n      - Second\n",
			".gramax": {
				templates: { "shared.md": "---\ntitle: Shared template\n---\n\n[inline-property:shared-choice]\n" },
			},
		},
	},
});

catalogTest("edits a variable defined by the template owner", async ({ sharedPage, catalogPage }) => {
	await evaluateOnApp(
		sharedPage,
		async () => {
			const app = await window.app;
			const workspace = app.wm.current();
			const ctx = await app.contextFactory.fromWeb({ language: "en" });
			const catalog = await workspace.getCatalog("template-properties", ctx);
			const owner = await workspace.getCatalog("template-owner", ctx);
			if (!catalog.articleScopes.get("test-template-owner")) {
				catalog.articleScopes.register("test-template-owner", {
					title: { en: "Template owner" },
					resolve: async (type, id) => {
						const article =
							type === "template" ? await owner.customProviders.templateProvider.getArticle(id) : null;
						return article ? { article, owner } : null;
					},
				});
			}
			catalog.findArticle("template-properties/article", []).markParseStale();
			await window.refreshPage();
		},
		undefined,
	);

	const variable = sharedPage.getByTestId("inline-property");
	await expect(variable).toBeVisible();
	await variable.click();
	await sharedPage.getByRole("menuitemradio", { name: "Second", exact: true }).click();
	await sharedPage.keyboard.press("Escape");
	await expect(variable).toHaveText("Second");
	await expect
		.poll(() => catalogPage.currentArticleProps())
		.toMatchObject({ properties: expect.arrayContaining([{ id: "shared-choice", value: ["Second"] }]) });
	await evaluateOnApp(sharedPage, async () => window.refreshPage(), undefined);
	await expect(variable).toHaveText("Second");
});
