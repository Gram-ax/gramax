import { expect } from "@playwright/test";
import { Select } from "@shared-pom/select";
import { editorTest } from "@web/fixtures/editor.fixture";
import { ArticleEditorPom } from "@web/pom/editor.pom";

// The first title an untitled article gets names its file, in every language at once.
const ARTICLE = "english-title";
const RU_FILE = `untitled/${ARTICLE}.md`;
const EN_FILE = `untitled/en/${ARTICLE}.md`;

const typeBody = async (editor: ArticleEditorPom, text: string) => {
	await editor.focusAtEnd();
	await editor.press("Enter");
	await editor.type(text);
	await editor.forceSave();
};

editorTest.use({
	files: {
		untitled: {
			"untitled.md": "# New Article\n",
			"doc-root.yml": "title: New Catalog\n",
		},
	},
	startUrl: "/-/-/-/-/untitled/untitled",
	isolated: false,
	firstEnter: false,
});

editorTest.describe("Multilanguage", () => {
	editorTest.describe.configure({ mode: "serial" });

	editorTest("Sets Russian as catalog primary language", async ({ catalogPage, sharedPage }) => {
		await editorTest.step("Russian is set as catalog primary language", async () => {
			const actions = await catalogPage.getCatalogActions();
			await actions.open();
			const configureItem = await actions.findItemByTitle("Configure catalog");
			await configureItem.click();

			await catalogPage.modal.getByText("Languages and Versions").click();

			const languageSelect = new Select(
				sharedPage,
				catalogPage.modal.getByRole("combobox").filter({ hasText: "English" }),
			);
			await languageSelect.open();
			const russianItem = await languageSelect.findItemByTitle("Русский");
			await russianItem.click();
			await catalogPage.modal.getByRole("button", { name: "Save" }).click();
		});

		await editorTest.step("language switcher shows Russian", async () => {
			await expect(sharedPage.locator('[data-qa="switch-content-language"]:visible')).toHaveAccessibleName(
				"Русский",
			);
		});
	});

	editorTest("Adds English as second language from right panel", async ({ catalogPage, sharedPage }) => {
		await sharedPage.locator('[data-qa="switch-content-language"]:visible').click();
		await sharedPage.getByText("Add language").click();
		await sharedPage.getByText("English").click();
		await catalogPage.assertUrl("/-/-/-/-/untitled/en/untitled");
	});

	editorTest("Edits English article title and content", async ({ catalogPage, editor }) => {
		await catalogPage.goto("/-/-/-/-/untitled/en/untitled");
		await editor.focusAtTitleEnd();
		await editor.type("English title");
		await typeBody(editor, "English body");

		await expect.poll(() => catalogPage.readFile(EN_FILE)).toContain("English body");
		expect(await catalogPage.readFile(EN_FILE)).toContain("title: English title");
		const russian = await catalogPage.readFile(RU_FILE);
		expect(russian).toContain("title: New Article");
		expect(russian).not.toContain("English");
	});

	// No `editor` fixture: it opens `startUrl`, and the article there has been renamed by now.
	editorTest("Switches to Russian language version", async ({ catalogPage, sharedPage }) => {
		const editor = new ArticleEditorPom(catalogPage);
		await catalogPage.goto(`/-/-/-/-/untitled/en/${ARTICLE}`);

		await editorTest.step("Russian article is open and editable", async () => {
			await sharedPage.locator('[data-qa="switch-content-language"]:visible').click();
			await sharedPage.getByTestId("dropdown-content").getByText("Русский").click();
			await catalogPage.assertUrl(`/-/-/-/-/untitled/${ARTICLE}`);
			// A closing menu hands focus back to its trigger, and would take it from the editor.
			await expect(sharedPage.getByTestId("dropdown-content")).toBeHidden();

			await expect(editor.title).toHaveText("New Article");
			await expect(editor.body.getByText("English body")).toBeHidden();
			await typeBody(editor, "Russian body");

			await expect.poll(() => catalogPage.readFile(RU_FILE)).toContain("Russian body");
			expect(await catalogPage.readFile(EN_FILE)).not.toContain("Russian body");
		});
	});
});
