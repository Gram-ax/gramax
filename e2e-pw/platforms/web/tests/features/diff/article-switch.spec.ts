import { expect } from "@playwright/test";
import { gitTest as test } from "@web/fixtures/git.fixture";
import { ArticleEditorPom } from "@web/pom/editor.pom";
import { diffPanel } from "@web/utils/diffSeam";
import { ARTICLE_TITLE, catalogFiles, prepareLinkedCatalog, remoteCatalogUrl } from "../git/catalog-setup";

test.use({ isolated: false });
test.describe.configure({ mode: "serial" });

const OTHER = "other";
const OTHER_TITLE = "Other";
const EDITED_TEXT = "Edited before switching articles";

let catalogName: string;

test.describe("diff survives switching articles", () => {
	test("links a fresh catalog with two articles", async ({ catalogPage, sharedPage, tempRepoName }) => {
		catalogName = tempRepoName;
		await prepareLinkedCatalog(catalogPage, sharedPage, {
			name: catalogName,
			files: catalogFiles(catalogName, { [`${OTHER}.md`]: `---\ntitle: ${OTHER_TITLE}\n---\n\nB\n` }),
		});
		await catalogPage.git().closePublish();
	});

	test("switching articles keeps the diff on", async ({ catalogPage, sharedPage }) => {
		test.setTimeout(180_000);
		await catalogPage.goto(remoteCatalogUrl(catalogName));
		await catalogPage.waitForLoad();

		const editor = new ArticleEditorPom(catalogPage);
		await editor.rewrite(EDITED_TEXT);
		await editor.assertMarkdownContains(EDITED_TEXT);

		const toggle = sharedPage.getByTestId("tb-diff-toggler");
		const panel = diffPanel(sharedPage);
		const diffQuery = () => sharedPage.evaluate(() => new URL(location.href).searchParams.get("diff"));

		await toggle.click();
		await expect(panel).toBeVisible({ timeout: 60_000 });
		await expect(toggle).toHaveAttribute("data-state", "on");

		await catalogPage.navItem(OTHER_TITLE).click();
		await expect(sharedPage).toHaveURL(new RegExp(`/${OTHER}(\\?|$)`));
		await expect(editor.editable).toContainText("B");
		await expect(toggle).toHaveAttribute("data-state", "on", { timeout: 30_000 });
		expect(await diffQuery()).toBe("1");

		await catalogPage.navItem(ARTICLE_TITLE).click();
		await expect(editor.editable).toContainText(EDITED_TEXT);
		await expect(panel).toBeVisible({ timeout: 60_000 });
		await expect(toggle).toHaveAttribute("data-state", "on");
		expect(await diffQuery()).toBe("1");

		const git = catalogPage.git();
		await git.openPublish();
		await git.publishTab.getByText(ARTICLE_TITLE, { exact: true }).first().click();
		await expect(panel).toBeVisible({ timeout: 60_000 });
		await expect(editor.editable).toContainText(EDITED_TEXT);
		await git.closePublish();
		await expect(toggle).toHaveAttribute("data-state", "on");
		await expect(panel).toBeVisible();
		expect(await diffQuery()).toBe("1");
	});
});
