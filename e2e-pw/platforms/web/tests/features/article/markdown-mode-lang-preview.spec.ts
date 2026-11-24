import { expect, type Locator } from "@playwright/test";
import { catalogTest } from "@web/fixtures/catalog.fixture";

const LONG_LINE = "A long markdown line that should wrap inside its own pane. ".repeat(12);

const boxOf = async (locator: Locator) => {
	const box = await locator.boundingBox();
	if (!box) throw new Error("element has no layout box");
	return box;
};

catalogTest.use({
	files: {
		ml: {
			"doc-root.yml": "title: ML\nlanguage: ru\nsupportedLanguages:\n  - ru\n  - en\n",
			"notes.md": "---\ntitle: Заметки\n---\n\nТекст основной версии статьи.\n",
			en: {
				"_index.md": "",
				"notes.md": `---\ntitle: Notes\n---\n\n${LONG_LINE}\n`,
			},
		},
	},
	startUrl: "/-/-/-/-/ml/en/notes",
});

catalogTest.describe("Markdown mode next to the main-language preview", () => {
	catalogTest("the markdown editor stays out of the preview column", async ({ catalogPage }) => {
		const page = catalogPage.raw;
		await catalogPage.goto("/-/-/-/-/ml/en/notes?mode=markdown");

		const preview = page.locator(".preview-article");
		const column = page.locator(".main-article");
		const markdown = column.locator(".monaco-editor").first();
		await expect(preview).toBeVisible();
		await expect(markdown).toBeVisible();

		const markdownBox = await boxOf(markdown);
		const columnBox = await boxOf(column);
		const previewBox = await boxOf(preview);
		expect(markdownBox.x).toBeGreaterThanOrEqual(columnBox.x);
		expect(markdownBox.x + markdownBox.width).toBeLessThanOrEqual(previewBox.x);
	});
});
