import { expect, type Page } from "@playwright/test";
import { catalogTest } from "@web/fixtures/catalog.fixture";
import { ArticleEditorPom } from "@web/pom/editor.pom";

const ARTICLES = 5;

const tableArticle = (n: number) =>
	`---\ntitle: Table ${n}\n---\n\n| Name | Value |\n|---|---|\n| a | ${n} |\n| b | ${n + 1} |\n`;

catalogTest.use({
	startUrl: "/",
	files: {
		"release-catalog": {
			"doc-root.yml": "title: Release Catalog\n",
			...Object.fromEntries(
				Array.from({ length: ARTICLES }, (_, i) => [`table-${i + 1}.md`, tableArticle(i + 1)]),
			),
		},
	},
});

/**
 * How many tiptap editors the page still holds, counted on the heap after a full collection.
 *
 * `queryObjects` finds every object built on the editor prototype that survived the collection —
 * whatever still references it, which is what a leak is.
 */
const liveEditors = async (page: Page): Promise<number> => {
	const cdp = await page.context().newCDPSession(page);
	try {
		await cdp.send("HeapProfiler.collectGarbage");
		const { result: proto } = await cdp.send("Runtime.evaluate", {
			expression: "window.editorPrototype",
		});
		const { objects } = await cdp.send("Runtime.queryObjects", { prototypeObjectId: proto.objectId! });
		const { result } = await cdp.send("Runtime.callFunctionOn", {
			objectId: objects.objectId!,
			functionDeclaration: "function () { return this.length; }",
			returnByValue: true,
		});
		return result.value as number;
	} finally {
		await cdp.detach();
	}
};

catalogTest("closing more articles keeps no more editors alive", async ({ basePage, catalogPage, sharedPage }) => {
	const editor = new ArticleEditorPom(catalogPage);

	const openAndClose = async (n: number) => {
		await basePage.navigate(`/-/-/-/-/release-catalog/table-${n}`);
		await expect(editor.title).toHaveText(`Table ${n}`);
		await expect(editor.body.getByRole("table")).toBeVisible();
		await basePage.navigate("/");
		await expect(sharedPage.getByRole("button", { name: "Release Catalog" })).toBeVisible();
	};

	await basePage.navigate("/-/-/-/-/release-catalog/table-1");
	await expect(editor.title).toHaveText("Table 1");
	await sharedPage.evaluate(() => {
		(window as unknown as { editorPrototype: object }).editorPrototype = Object.getPrototypeOf(window.debug.editor);
	});

	await openAndClose(1);
	const afterOne = await liveEditors(sharedPage);

	for (let n = 2; n <= ARTICLES; n++) await openAndClose(n);

	expect(await liveEditors(sharedPage), "editors alive after closing more articles").toBeLessThanOrEqual(afterOne);
});
