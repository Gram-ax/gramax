import { expect } from "@playwright/test";
import { gitTest as test } from "@web/fixtures/git.fixture";
import { ArticleEditorPom } from "@web/pom/editor.pom";
import { changeBars, diffPanel } from "@web/utils/diffSeam";
import { catalogFiles, prepareLinkedCatalog, remoteCatalogUrl } from "../git/catalog-setup";

test.use({ isolated: false });

const EDITED = "edited";
const UNTOUCHED = "untouched";

test("diff mode stays on across articles until it is turned off", async ({ catalogPage, sharedPage, tempRepoName }) => {
	test.setTimeout(240_000);
	await prepareLinkedCatalog(catalogPage, sharedPage, {
		name: tempRepoName,
		files: catalogFiles(tempRepoName, {
			[`${EDITED}.md`]: "---\ntitle: Edited\n---\n\nПервый абзац.\n",
			[`${UNTOUCHED}.md`]: "---\ntitle: Untouched\n---\n\nНичего не меняется.\n",
		}),
	});
	await catalogPage.git().closePublish();
	await catalogPage.goto(remoteCatalogUrl(tempRepoName, EDITED));
	await catalogPage.waitForLoad();

	const editor = new ArticleEditorPom(catalogPage);
	await editor.focusAtEnd();
	await editor.type(" Дописано.");
	await editor.forceSave();

	const toggle = sharedPage.getByTestId("tb-diff-toggler");
	await toggle.click();
	await expect(diffPanel(sharedPage)).toBeVisible({ timeout: 60_000 });
	await expect(toggle).toHaveAttribute("data-state", "on");

	const navLink = (title: string) =>
		sharedPage.getByRole("navigation", { name: "Catalog navigation" }).getByRole("link", { name: title });

	await navLink("Untouched").click();
	await expect(editor.proseMirror).toContainText("Ничего не меняется.", { timeout: 60_000 });
	await expect(toggle, "an unchanged article keeps the mode on").toHaveAttribute("data-state", "on");

	await navLink("Edited").click();
	await expect(editor.proseMirror).toContainText("Дописано.", { timeout: 60_000 });
	await expect(toggle).toHaveAttribute("data-state", "on");
	await expect(changeBars(sharedPage).first(), "the next changed article is highlighted").toBeVisible({
		timeout: 60_000,
	});

	// The publish panel opens a changed article in the diff, and closing the panel leaves the mode on.
	const git = catalogPage.git();
	await git.openPublish();
	await git.publishTab.getByText("Edited", { exact: true }).first().click();
	await expect(diffPanel(sharedPage)).toBeVisible({ timeout: 60_000 });
	await expect(editor.proseMirror).toContainText("Дописано.");
	await git.closePublish();
	await expect(toggle, "closing the publish panel keeps the mode on").toHaveAttribute("data-state", "on");
	await expect(diffPanel(sharedPage)).toBeVisible();
	await expect(sharedPage).toHaveURL(/[?&]diff=1/);

	// Search opens an article through the router, not through a link.
	const search = catalogPage.search();
	await search.open();
	await search.query("Untouched");
	await search.openResult(search.articleResult("Untouched"));
	await expect(editor.proseMirror).toContainText("Ничего не меняется.", { timeout: 60_000 });
	await expect(toggle, "a move through the router keeps the mode on").toHaveAttribute("data-state", "on");
	await expect(sharedPage).toHaveURL(/[?&]diff=1/);

	await toggle.click();
	await expect(toggle).toHaveAttribute("data-state", "off");
	await navLink("Edited").click();
	await expect(editor.proseMirror).toContainText("Дописано.", { timeout: 60_000 });
	await expect(toggle, "turned off, it stays off").toHaveAttribute("data-state", "off");
	await expect(changeBars(sharedPage)).toHaveCount(0);
});
