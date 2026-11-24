import { expect, type Page } from "@playwright/test";
import { dropFocus } from "@utils/snapshot";
import { md } from "@utils/utils";
import { editorTest } from "@web/fixtures/editor.fixture";

const content = md`
	7. a

	8. b

	   3. c
`;

const lists = (page: Page) => page.locator(".article-body ol");

// The markers are what the reader sees: the outer list counts from 7 in digits, the nested one from c in letters.
const expectStartNumbers = async (page: Page, snapshot: string) => {
	const outer = lists(page).first();
	await expect(outer).toHaveAttribute("start", "7");
	await expect(outer.locator("ol")).toHaveAttribute("start", "3");
	await page.mouse.move(0, 0);
	await dropFocus(page);
	await expect(outer).toHaveScreenshot(snapshot);
};

editorTest.describe("Ordered list start number", () => {
	editorTest("editor shows the list from its start number", async ({ editor, sharedPage }) => {
		await editor.setMarkdown(content);
		await expectStartNumbers(sharedPage, "list-start-editor.png");
	});

	editorTest("read mode shows the list from its start number", async ({ editor, sharedPage, catalogPage }) => {
		await editor.setMarkdown(content);
		await sharedPage.evaluate(async () => {
			const app = await window.app;
			app.conf.isReadOnly = true;
			await window.refreshPage();
		});
		try {
			await catalogPage.waitForLoad();
			await expect(editor.body).toHaveCount(0);
			await expectStartNumbers(sharedPage, "list-start-read-mode.png");
		} finally {
			await sharedPage.evaluate(async () => {
				const app = await window.app;
				app.conf.isReadOnly = false;
				await window.refreshPage();
			});
		}
	});

	editorTest("nested list written right under the item's text shows as a list", async ({ editor, sharedPage }) => {
		await editor.setMarkdown(md`
			0. dfaasdfads
			   2. adsf
			   3. dasf
			   4.
			1. sadfads
		`);

		const outer = lists(sharedPage).first();
		await expect(outer.locator(":scope > li")).toHaveCount(2);
		const nested = outer.locator(":scope > li").first().locator("ol");
		await expect(nested).toHaveAttribute("start", "2");
		await expect(nested.locator("li")).toHaveCount(3);
		await expect(outer.locator(":scope > li").first().locator("p").first()).toHaveText("dfaasdfads");

		await nested.locator("li").nth(1).click();
		await sharedPage.keyboard.press("End");
		await sharedPage.keyboard.type("!");
		await editor.assertMarkdownContains("0. dfaasdfads\n\n   2. adsf\n   3. dasf!\n");
	});

	editorTest("pasted HTML list keeps its start number", async ({ editor, sharedPage }) => {
		await editor.pasteHtml('<ol start="7"><li>a</li></ol>');
		const pasted = lists(sharedPage).first();
		await expect(pasted).toHaveAttribute("start", "7");
		await editor.assertMarkdown("7. a");
		await sharedPage.mouse.move(0, 0);
		await dropFocus(sharedPage);
		await expect(pasted).toHaveScreenshot("list-start-pasted.png");
	});
});
