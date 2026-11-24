import { editorTest } from "@web/fixtures/editor.fixture";
import { expect } from "playwright/test";

editorTest.use({
	startUrl: "/template-switch",
	initMd: "# Draft\n\nInitial article text",
	files: {
		"template-switch": {
			".doc-root.yaml": "title: Template switching\n",
			"article.md": "---\ntitle: Article\n---\n\n",
			".gramax": {
				templates: {
					"first.md": "---\ntitle: First template\n---\n\nContent from the first template\n",
					"second.md": "---\ntitle: Second template\n---\n\nContent from the second template\n",
				},
			},
		},
	},
});

editorTest("applies each template on the first selection", async ({ editor, sharedPage }) => {
	const templates = [
		["First template", "Content from the first template"],
		["Second template", "Content from the second template"],
		["First template", "Content from the first template"],
	];
	for (const [name, content] of templates) {
		await sharedPage.getByTestId("article-templates").click();
		await sharedPage.getByRole("menuitem", { name, exact: true }).click();
		await sharedPage.getByRole("alertdialog").getByRole("button", { name: "Continue" }).click();
		await expect(sharedPage.getByTestId("article-templates")).toHaveText(name);
		await editor.assertMarkdownContains(content);
		await expect(editor.body.getByText(content, { exact: true })).toBeVisible();
	}
});
