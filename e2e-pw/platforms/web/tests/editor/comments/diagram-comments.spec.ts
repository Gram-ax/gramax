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
	{ tagName: "Plant-uml", menuName: "PlantUML", written: /^<comment id="[^"]+">\n {2}```plant-uml\n/ },
	{ tagName: "Bpmn", menuName: "BPMN", written: /^<comment id="[^"]+"><bpmn path=/ },
];

const diagram = (page: Page) => page.getByRole("figure", { name: "Diagram" });

const insertDiagram = async (editor: ArticleEditorPom, page: Page, menuName: string) => {
	await editor.clickToolbar("semiBlocks");
	await page.getByRole("menuitemradio", { name: menuName, exact: true }).click();
	await expect(diagram(page)).toBeVisible();
};

// The renderer answers a new PlantUML diagram the moment the editor takes focus, so its drawing lands in
// the article right then — under the click on the fresh diagram.
const answerPlantUmlOnEditorFocus = (page: Page) =>
	page.evaluate(() => {
		const editor = window.debug.editor;
		if (!editor || editor.isDestroyed) throw new Error("the article editor is not mounted");
		const focused = new Promise<void>((resolve) =>
			editor.view.dom.addEventListener("focus", () => resolve(), { once: true }),
		);
		const fetch = window.fetch;
		window.fetch = (input, init) =>
			String(input).endsWith("/convert/plantuml")
				? focused.then(() => new Response('<svg xmlns="http://www.w3.org/2000/svg" width="40" height="20"/>'))
				: fetch(input, init);
	});

catalogTest.describe("A comment on a diagram", () => {
	catalogTest(
		"Plant-uml: is offered for a diagram clicked while the menu closes and its drawing lands",
		async ({ catalogPage, sharedPage }) => {
			const editor = new ArticleEditorPom(catalogPage);
			await catalogPage.waitForLoad();
			await editor.setMarkdown("(*)");
			await answerPlantUmlOnEditorFocus(sharedPage);

			await editor.clickToolbar("semiBlocks");
			await sharedPage.getByRole("menuitemradio", { name: "PlantUML", exact: true }).click();
			// the closing menu still hides the article from assistive technology; a mouse reaches it anyway
			await sharedPage
				.getByRole("figure", { name: "Diagram", includeHidden: true })
				.click({ position: { x: 5, y: 5 } });

			await expect(sharedPage.getByRole("button", { name: "Leave a comment" })).toBeVisible();
		},
	);

	catalogTest(
		"each diagram type is written to the file and read back after a reload",
		async ({ catalogPage, sharedPage }) => {
			const editor = new ArticleEditorPom(catalogPage);
			await catalogPage.waitForLoad();

			// Each step starts from an article holding nothing but the cursor, so no diagram sees the one before it.
			for (const { tagName, menuName, written: writtenShape } of DIAGRAMS) {
				await catalogTest.step(`${tagName}: is written to the file and read back after a reload`, async () => {
					await editor.setMarkdown("(*)");
					await insertDiagram(editor, sharedPage, menuName);

					await diagram(sharedPage).click({ position: { x: 5, y: 5 } });
					await sharedPage.getByRole("button", { name: "Leave a comment" }).click();

					const input = sharedPage.getByRole("textbox", { name: "Leave a comment" }).first();
					await input.click();
					await sharedPage.keyboard.type(`${tagName} note`);
					// the input closes once the comment is committed; reading the file before that races the save
					await sharedPage.keyboard.press("ControlOrMeta+Enter");
					await expect(input).toBeHidden();

					await editor.forceSave();
					const written = await editor.markdown();
					expect.soft(written).toMatch(writtenShape);

					await sharedPage.reload();
					await catalogPage.waitForLoad();

					// a node that got its comment back from the file offers to show it instead of leaving one
					await diagram(sharedPage).click({ position: { x: 5, y: 5 } });
					await expect.soft(sharedPage.getByRole("button", { name: "Show comment" })).toBeVisible();
					expect.soft(await editor.markdown()).toEqual(written);
				});
			}
		},
	);
});

catalogTest.describe("A comment on a note", () => {
	catalogTest(
		"is written as a container: no blank lines at its tags, the note one level deeper",
		async ({ catalogPage, sharedPage }) => {
			const editor = new ArticleEditorPom(catalogPage);
			await catalogPage.waitForLoad();
			await editor.setMarkdown('<note type="info">\n  (*)фываф\n</note>');

			// biome-ignore lint/plugin: the inline toolbar's role is not an ARIA role, so getByRole cannot reach it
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

			// biome-ignore lint/plugin: the note block has no role to select it by
			await expect(sharedPage.locator('[data-component="note"]')).toHaveCount(1);
			expect(await editor.markdown()).toEqual(written);
		},
	);
});
