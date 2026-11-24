import { expect, type Locator } from "@playwright/test";
import { nextTempRepoName } from "@utils/gitlab";
import { gitTest as test } from "@web/fixtures/git.fixture";
import { ArticleEditorPom } from "@web/pom/editor.pom";
import { changeBars, deletedMarkers, deletedStripes, diffPanel, expandDeletions } from "@web/utils/diffSeam";
import { hookCatalogPage } from "@web/utils/hookPages";
import { prepareLinkedCatalog, remoteCatalogUrl } from "../git/catalog-setup";

test.use({ isolated: false });
test.describe.configure({ mode: "serial" });

const ARTICLE = "restore";
const article = (body: string) => `---\ntitle: Restore\n---\n\n${body}`;
const BEFORE = article(
	"Первый абзац.\n\nУдаленный абзац про маршрут.\n\nПоследний абзац.\n\n- Пункт один\n- Пункт два\n- Пункт три удаляемый\n",
);
const AFTER = article(
	"Первый абзац.\n\nПоследний абзац.\n\n- Пункт один\n- Пункт два изменен\n\nНовая заметка о сроках сдачи.\n",
);

let catalogName: string;

test.describe("rollback from the diff view", () => {
	test.beforeAll(async ({ sharedPage, basePage, startUrl }, testInfo) => {
		const catalogPage = await hookCatalogPage({ sharedPage, basePage, startUrl }, testInfo);
		const tempRepoName = nextTempRepoName(testInfo.workerIndex);
		catalogName = tempRepoName;
		await prepareLinkedCatalog(catalogPage, sharedPage, {
			name: catalogName,
			files: { [catalogName]: { ".doc-root.yaml": `title: ${catalogName}\n`, [`${ARTICLE}.md`]: BEFORE } },
		});
		await catalogPage.git().closePublish();
		await catalogPage.createFileTree(sharedPage, { [catalogName]: { [`${ARTICLE}.md`]: AFTER } });
	});

	test("brings back a deleted paragraph and an edited list item, removes an added one", async ({
		catalogPage,
		sharedPage,
	}) => {
		test.setTimeout(180_000);
		await catalogPage.goto(`${remoteCatalogUrl(catalogName, ARTICLE)}?diff=1&oldScope=HEAD`);
		await catalogPage.waitForLoad();
		const editor = new ArticleEditorPom(catalogPage).proseMirror;
		const discard = sharedPage.getByRole("button", { name: "Discard" });
		const hoverUntilDiscard = async (target: Locator) => {
			await expect(async () => {
				await sharedPage.mouse.move(0, 0);
				await target.hover();
				await expect(discard).toBeVisible({ timeout: 2_000 });
			}).toPass({ timeout: 20_000 });
		};
		await expect(diffPanel(sharedPage)).toBeVisible({ timeout: 60_000 });

		await expect.poll(() => expandDeletions(sharedPage)).toBe(2);
		const itemBar = await editor
			.getByRole("deletion")
			.filter({ hasText: "Пункт три удаляемый" })
			.evaluate((item) => getComputedStyle(item, "::after"));
		expect(itemBar.content).not.toBe("none");
		expect(Number.parseFloat(itemBar.width)).toBe(3);
		await hoverUntilDiscard(deletedStripes(sharedPage).first());
		await discard.click();
		await expect(deletedMarkers(sharedPage)).toHaveCount(1);
		await expect(editor.getByText("Удаленный абзац про маршрут.", { exact: true })).toHaveCount(1);

		await hoverUntilDiscard(changeBars(sharedPage).first());
		await discard.click();
		await expect(editor.getByRole("listitem").filter({ hasText: "Пункт два" })).not.toContainText("изменен");
		await expect(changeBars(sharedPage)).toHaveCount(1);

		await hoverUntilDiscard(changeBars(sharedPage));
		await discard.click();
		await expect(editor.getByText("Новая заметка о сроках сдачи.", { exact: true })).toHaveCount(0);
		await expect(changeBars(sharedPage)).toHaveCount(0);
	});
});
