import { expect } from "@playwright/test";
import { nextTempRepoName } from "@utils/gitlab";
import { gitTest as test } from "@web/fixtures/git.fixture";
import { ArticleEditorPom } from "@web/pom/editor.pom";
import { hookCatalogPage } from "@web/utils/hookPages";
import { prepareLinkedCatalog, remoteCatalogUrl } from "../git/catalog-setup";

test.use({ isolated: false });
test.describe.configure({ mode: "serial" });

let catalogName: string;

test.describe("typing next to a deletion", () => {
	test.beforeAll(async ({ sharedPage, basePage, startUrl }, testInfo) => {
		const catalogPage = await hookCatalogPage({ sharedPage, basePage, startUrl }, testInfo);
		const tempRepoName = nextTempRepoName(testInfo.workerIndex);
		catalogName = tempRepoName;
		await prepareLinkedCatalog(catalogPage, sharedPage, {
			name: catalogName,
			files: {
				[catalogName]: {
					".doc-root.yaml": `title: ${catalogName}\n`,
					"caret.md": "---\ntitle: Caret\n---\n\nНужно дождаться ответа от клиента.\n\nВторой абзац.\n",
				},
			},
		});
		await catalogPage.git().closePublish();
	});

	test("keeps the caret after the typed text when the highlight appears", async ({ catalogPage, sharedPage }) => {
		test.setTimeout(180_000);
		await sharedPage.evaluate(() =>
			localStorage.setItem(
				"app-settings-cache",
				JSON.stringify({ state: { values: { contentCompare: { sensitivity: "hybrid" } } }, version: 1 }),
			),
		);
		await catalogPage.goto(`${remoteCatalogUrl(catalogName, "caret")}?diff=1&oldScope=HEAD`);
		await catalogPage.waitForLoad();
		await expect(sharedPage.getByTestId("tb-diff-toggler")).toHaveAttribute("data-state", "on", {
			timeout: 60_000,
		});

		const editor = new ArticleEditorPom(catalogPage).proseMirror;
		const paragraph = editor.getByRole("paragraph").filter({ hasText: "от клиента" });
		await expect(editor).toHaveAttribute("contenteditable", "true");
		// Inline highlights are plain decoration spans with no role: the class is the mark itself.
		const deleted = paragraph.locator(".diff-inline-deleted");
		const typed = paragraph.locator(":is(.diff-inline-inserted, .diff-inline-replaced)");
		const ownText = () =>
			paragraph.evaluate((node) => {
				const copy = node.cloneNode(true) as HTMLElement;
				copy.querySelectorAll(".diff-inline-deleted").forEach((widget) => widget.remove());
				return copy.textContent ?? "";
			});
		await expect(async () => {
			if ((await ownText()).endsWith(".")) {
				await paragraph.click();
				await sharedPage.keyboard.press("End");
				await sharedPage.keyboard.press("Backspace");
			}
			await expect(deleted).toHaveCount(1, { timeout: 2_000 });
		}).toPass({ timeout: 30_000 });
		await sharedPage.keyboard.type("ффф", { delay: 50 });
		await expect(typed.filter({ hasText: "ффф" })).toBeVisible();
		await sharedPage.keyboard.type("Ж");
		await expect(typed).toContainText("фффЖ");
	});
});
