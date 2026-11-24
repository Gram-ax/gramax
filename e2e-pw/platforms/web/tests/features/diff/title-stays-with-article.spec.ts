import { expect } from "@playwright/test";
import { BUSY_DRAIN } from "@utils/budgets";
import { navItem } from "@utils/catalogTree";
import { gitTest as test } from "@web/fixtures/git.fixture";
import type CatalogPage from "@web/pom/catalog.page";
import { ArticleEditorPom } from "@web/pom/editor.pom";
import { diffPanel } from "@web/utils/diffSeam";
import { ARTICLE, ARTICLE_TITLE, catalogFiles, prepareLinkedCatalog, remoteCatalogUrl } from "../git/catalog-setup";

// The diff editor is built from the extension list of the last normal editor. When that list carried the
// normal editor's title handler, leaving the title of another article in the diff saved that article's
// title into the file the diff was entered from (!4275).

test.use({ isolated: false });
test.describe.configure({ mode: "serial" });

const OTHER = "other";
const OTHER_TITLE = "Other";
const SWITCHES = 3;

let catalogName: string;

const readFile = (catalogPage: CatalogPage, path: string) =>
	catalogPage.evaluateOnApp(async (path) => {
		const { wm } = await window.app!;
		return await wm.current().getFileProvider().read(window.debug.intoPath(path));
	}, path);

test.describe("a title in the diff stays with its article", () => {
	test("links a catalog with two articles and edits both", async ({ catalogPage, sharedPage, tempRepoName }) => {
		catalogName = tempRepoName;
		await prepareLinkedCatalog(catalogPage, sharedPage, {
			name: catalogName,
			files: catalogFiles(catalogName, { [`${OTHER}.md`]: `---\ntitle: ${OTHER_TITLE}\n---\n\nB\n` }),
		});
		await catalogPage.git().closePublish();
		await catalogPage.createFileTree(sharedPage, {
			[catalogName]: {
				[`${ARTICLE}.md`]: `---\ntitle: ${ARTICLE_TITLE}\n---\n\nA edited\n`,
				[`${OTHER}.md`]: `---\ntitle: ${OTHER_TITLE}\n---\n\nB edited\n`,
			},
		});
	});

	test("leaving the title of another article does not rename the first one", async ({ catalogPage, sharedPage }) => {
		test.setTimeout(180_000);
		await catalogPage.goto(remoteCatalogUrl(catalogName));
		await catalogPage.waitForLoad();

		const editor = new ArticleEditorPom(catalogPage);
		await expect(editor.editable).toContainText("A edited");

		const toggle = sharedPage.getByTestId("tb-diff-toggler");
		await toggle.click();
		await expect(diffPanel(sharedPage)).toBeVisible({ timeout: 60_000 });

		const title = editor.editable.getByRole("paragraph").first();
		for (let i = 0; i < SWITCHES; i++) {
			await catalogPage.navItem(OTHER_TITLE).click();
			await expect(editor.editable).toContainText("B edited");
			await expect(toggle).toHaveAttribute("data-state", "on", { timeout: 30_000 });
			// The toggle and the text hold in the normal editor too; only the diff editor carries the
			// inherited title handler, and the panel is drawn only for an editor with diff stops.
			await expect(diffPanel(sharedPage)).toBeVisible({ timeout: 60_000 });
			await title.click();
			await editor.editable.getByRole("paragraph").last().click();

			await catalogPage.navItem(ARTICLE_TITLE).click();
			await expect(editor.editable).toContainText("A edited");
		}

		// A wrong save fires while the other article is open, several navigations back; a reload rebuilds
		// the tree from the files.
		await editor.forceSave();
		// The wrong write is queued by a renderer that is already gone, so forceSave does not wait for
		// it; it holds AppBusy "save" until it lands, and a reload before that would drop it.
		await expect
			.poll(() => sharedPage.evaluate(() => window.appBusy?.().counts.save ?? 0), { timeout: BUSY_DRAIN })
			.toBe(0);
		await catalogPage.goto(remoteCatalogUrl(catalogName));
		await catalogPage.waitForLoad();
		const first = await readFile(catalogPage, `${catalogName}/${ARTICLE}.md`);
		expect(first, "the first article keeps its own title").toContain(`title: ${ARTICLE_TITLE}\n`);
		expect(first).not.toContain(`title: ${OTHER_TITLE}`);
		expect(await readFile(catalogPage, `${catalogName}/${OTHER}.md`)).toContain(`title: ${OTHER_TITLE}\n`);
		await expect(navItem(sharedPage, ARTICLE_TITLE), "the tree keeps the first title").toBeVisible();
	});
});
