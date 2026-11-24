import { expect } from "@playwright/test";
import { catalogTest } from "@web/fixtures/catalog.fixture";
import { ArticleEditorPom } from "@web/pom/editor.pom";

/**
 * A text comment opens its input over whatever lies below the text — here, a picture. A click on
 * the picture selects it before the unsaved comment asks to be kept, and the picture's toolbar
 * used to stay on top of the input, its own "Leave a comment" where the text comment is sent.
 */
catalogTest.use({
	startUrl: "/commenting/sandbox",
	dir: new URL(".", import.meta.url),
	isolated: true,
});

catalogTest.describe("A text comment beside a picture", () => {
	catalogTest("keeps its input above the picture's toolbar and is saved", async ({ catalogPage, sharedPage }) => {
		const editor = new ArticleEditorPom(catalogPage);
		await catalogPage.waitForLoad();
		await editor.setMarkdown(
			"Строка (*)текста над картинкой.\n\n![Comment toolbar picture](img/shot.svg){width=200px height=120px}",
		);

		await sharedPage.keyboard.down("Shift");
		for (let i = 0; i < 6; i++) await sharedPage.keyboard.press("ArrowRight");
		await sharedPage.keyboard.up("Shift");

		await sharedPage.getByRole("button", { name: "Leave a comment", exact: true }).click();
		const galleryButton = sharedPage.getByRole("button", { name: "Turn into gallery", exact: true });
		const input = sharedPage.getByRole("textbox", { name: "Leave a comment" }).first();
		await input.click();
		await sharedPage.keyboard.type("text note");

		const picture = sharedPage.getByRole("img", { name: "Comment toolbar picture", exact: true });
		const box = await picture.boundingBox();
		await sharedPage.mouse.click(box.x + box.width - 10, box.y + box.height - 10);
		await sharedPage.getByRole("button", { name: "Continue editing" }).click();

		await expect(galleryButton).toBeHidden();
		const inputOnTop = await input.evaluate((el) => {
			const rect = el.getBoundingClientRect();
			const top = document.elementFromPoint(rect.right - 5, rect.top + rect.height / 2);
			return !!top && el.contains(top);
		});
		expect(inputOnTop).toBe(true);

		await input.click();
		await sharedPage.keyboard.press("ControlOrMeta+Enter");
		await expect(input).toBeHidden();

		// Closing the comment restores the selected picture toolbar without another click.
		await expect(galleryButton).toBeVisible();

		await editor.forceSave();
		expect(await editor.markdown()).toMatch(/^Строка <comment id="[^"]+">текста<\/comment> над картинкой\./);
	});
});
