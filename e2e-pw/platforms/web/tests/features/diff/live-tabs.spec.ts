import { expect } from "@playwright/test";
import { gitTest as test } from "@web/fixtures/git.fixture";
import { ArticleEditorPom } from "@web/pom/editor.pom";
import { changeBars, diffPanel } from "@web/utils/diffSeam";
import { catalogFiles, prepareLinkedCatalog, remoteCatalogUrl } from "../git/catalog-setup";

test.use({ isolated: false });

const ARTICLE = "tabs";
const BODY = `---\ntitle: Tabs\n---\n\n[tabs]\n\n[tab:Cloud]\n\nОткройте приложение.\n\nНажмите «Войти».\n\n[/tab]\n\n[tab:Open Source]\n\nСкачайте приложение.\n\nЗапустите его.\n\n[/tab]\n\n[/tabs]\n`;

test("a live diff keeps the bars with their tab", async ({ catalogPage, sharedPage, tempRepoName }) => {
	test.setTimeout(240_000);
	await prepareLinkedCatalog(catalogPage, sharedPage, {
		name: tempRepoName,
		files: catalogFiles(tempRepoName, { [`${ARTICLE}.md`]: BODY }),
	});
	await catalogPage.git().closePublish();
	await catalogPage.goto(remoteCatalogUrl(tempRepoName, ARTICLE));
	await catalogPage.waitForLoad();

	const editor = new ArticleEditorPom(catalogPage);
	await editor.proseMirror.getByText("Откройте приложение.").click();
	await sharedPage.keyboard.press("End");
	await sharedPage.keyboard.type(" Дописано.");
	await editor.forceSave();

	await sharedPage.getByTestId("tb-diff-toggler").click();
	await expect(diffPanel(sharedPage)).toBeVisible({ timeout: 60_000 });
	await expect(changeBars(sharedPage).first()).toBeVisible({ timeout: 60_000 });

	const tabs = editor.proseMirror.locator('[data-component="tabs"]');
	await tabs.getByText("Open Source", { exact: true }).click();
	await expect(changeBars(sharedPage), "the other tab shows no bars of the changed one").toHaveCount(0);
	await tabs.getByText("Cloud", { exact: true }).click();
	await expect(changeBars(sharedPage).first(), "the changed tab gets its bars back").toBeVisible();
});
