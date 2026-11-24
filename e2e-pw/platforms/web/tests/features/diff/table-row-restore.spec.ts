import { expect } from "@playwright/test";
import { gitTest as test } from "@web/fixtures/git.fixture";
import { ArticleEditorPom } from "@web/pom/editor.pom";
import { changeBars, deletedMarkers, deletedStripes, diffPanel, expandDeletions } from "@web/utils/diffSeam";
import { prepareLinkedCatalog, remoteCatalogUrl } from "../git/catalog-setup";

test.use({ isolated: false });
test.describe.configure({ mode: "serial" });

const ARTICLE = "table-row-restore";
const BODY = `---\ntitle: Table row restore\n---\n\nТекст.\n\n| Элемент {width=180px} | Inline-разметка | Блочный узел |\n|---|---|---|\n| Ссылка | Да | Нет |\n| Примечание | Нет | Да |\n| Изображение | Нет | Да |\n`;

type RowEditor = {
	state: { doc: { descendants: (visit: (node: { isText: boolean; text?: string }, pos: number) => void) => void } };
	chain: () => { focus: (at: number) => { deleteRow: () => { run: () => boolean } } };
};

test("a deleted row brought back leaves no changes in a table with a column width", async ({
	catalogPage,
	sharedPage,
	tempRepoName,
}) => {
	test.setTimeout(180_000);
	await prepareLinkedCatalog(catalogPage, sharedPage, {
		name: tempRepoName,
		files: { [tempRepoName]: { ".doc-root.yaml": `title: ${tempRepoName}\n`, [`${ARTICLE}.md`]: BODY } },
	});
	await catalogPage.git().closePublish();
	await catalogPage.goto(remoteCatalogUrl(tempRepoName, ARTICLE));
	await catalogPage.waitForLoad();
	const lastCell = new ArticleEditorPom(catalogPage).proseMirror.getByRole("cell", { name: "Изображение" });
	await expect(lastCell).toBeVisible({ timeout: 60_000 });

	await sharedPage.evaluate(() => {
		const host = document.querySelector("table")?.closest(".ProseMirror") as
			| (Element & { editor: RowEditor })
			| null;
		if (!host) return;
		let at = 0;
		host.editor.state.doc.descendants((node, pos) => {
			if (node.isText && node.text === "Изображение") at = pos + 1;
		});
		host.editor.chain().focus(at).deleteRow().run();
	});
	await expect(lastCell).toHaveCount(0);

	await sharedPage.getByTestId("tb-diff-toggler").click();
	await expect(diffPanel(sharedPage)).toBeVisible({ timeout: 60_000 });
	await expect.poll(() => expandDeletions(sharedPage)).toBe(1);
	const discard = sharedPage.getByRole("button", { name: "Discard" });
	await expect(async () => {
		await sharedPage.mouse.move(0, 0);
		await deletedStripes(sharedPage).first().hover();
		await expect(discard).toBeVisible({ timeout: 2_000 });
	}).toPass({ timeout: 20_000 });
	await discard.click();

	await expect(deletedMarkers(sharedPage)).toHaveCount(0);
	await expect(lastCell).toBeVisible();
	await expect(changeBars(sharedPage)).toHaveCount(0);
});
