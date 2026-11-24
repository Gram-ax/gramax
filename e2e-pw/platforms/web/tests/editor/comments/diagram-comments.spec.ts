import { expect, type Page } from "@playwright/test";
import { catalogTest } from "@web/fixtures/catalog.fixture";
import { ArticleEditorPom } from "@web/pom/editor.pom";

/**
 * Every diagram type is offered a comment by its block toolbar, and each is written to the file as
 * a tag of its own. A tag the reader does not unwrap leaves an article that cannot be read back:
 * a comment on BPMN used to make every save after it fail.
 */
catalogTest.use({
	startUrl: "/commenting/sandbox",
	dir: new URL(".", import.meta.url),
	isolated: true,
});

// A new Mermaid or PlantUML diagram is written into the article as a fence; BPMN keeps its own file.
const DIAGRAMS = [
	{ tagName: "Mermaid", menuName: "Mermaid", written: /^<comment id="[^"]+">\n {2}```mermaid\n/ },
	{ tagName: "Plant-uml", menuName: "PlantUml", written: /^<comment id="[^"]+">\n {2}```plant-uml\n/ },
	{ tagName: "Bpmn", menuName: "BPMN", written: /^<comment id="[^"]+"><bpmn path=/ },
];
const DIAGRAM = '[data-qa="qa-diagram-data"]';

const insertDiagram = async (editor: ArticleEditorPom, page: Page, menuName: string) => {
	await editor.clickToolbar("semiBlocks");
	await page.getByRole("menuitemradio", { name: menuName }).click();
	await expect(page.locator(DIAGRAM)).toBeVisible();
};

catalogTest.describe("A comment on a diagram", () => {
	for (const { tagName, menuName, written: writtenShape } of DIAGRAMS) {
		catalogTest(
			`${tagName}: is written to the file and read back after a reload`,
			async ({ catalogPage, sharedPage }) => {
				const editor = new ArticleEditorPom(catalogPage);
				await catalogPage.waitForLoad();
				await editor.setMarkdown("(*)");
				await insertDiagram(editor, sharedPage, menuName);

				await sharedPage.locator(".node-diagrams").click({ position: { x: 5, y: 5 } });
				const toolbar = sharedPage.locator('[role="article-inline-toolbar"]');
				await toolbar.getByRole("button", { name: "Leave a comment" }).click();

				const input = sharedPage.getByRole("textbox", { name: "Leave a comment" }).first();
				await input.click();
				await sharedPage.keyboard.type(`${tagName} note`);
				// the input closes once the comment is committed; reading the file before that races the save
				await sharedPage.keyboard.press("ControlOrMeta+Enter");
				await expect(input).toBeHidden();

				await editor.forceSave();
				const written = await editor.markdown();
				expect(written).toMatch(writtenShape);

				await sharedPage.reload();
				await catalogPage.waitForLoad();

				// the outline sits inside the diagram container, and it is drawn only for a node that got
				// its comment back from the file
				await expect(sharedPage.locator(`${DIAGRAM} [data-comment-block="true"]`)).toHaveCount(1);
				expect(await editor.markdown()).toEqual(written);
			},
		);
	}
});

catalogTest.describe("A comment on a note", () => {
	catalogTest(
		"is written as a container: no blank lines at its tags, the note one level deeper",
		async ({ catalogPage, sharedPage }) => {
			const editor = new ArticleEditorPom(catalogPage);
			await catalogPage.waitForLoad();
			await editor.setMarkdown('<note type="info">\n  (*)фываф\n</note>');

			const toolbar = sharedPage.locator('[role="article-inline-toolbar"]');
			await toolbar.getByRole("button", { name: "Leave a comment" }).click();

			const input = sharedPage.getByRole("textbox", { name: "Leave a comment" }).first();
			await input.click();
			await sharedPage.keyboard.type("note comment");
			await sharedPage.keyboard.press("ControlOrMeta+Enter");
			await expect(input).toBeHidden();

			await editor.forceSave();
			const written = await editor.markdown();
			expect(written).toMatch(
				/^<comment id="[^"]+">\n {2}<note type="info">\n {4}фываф\n {2}<\/note>\n<\/comment>\n?$/,
			);

			await sharedPage.reload();
			await catalogPage.waitForLoad();

			await expect(sharedPage.locator('[data-component="note"]')).toHaveCount(1);
			expect(await editor.markdown()).toEqual(written);
		},
	);
});
