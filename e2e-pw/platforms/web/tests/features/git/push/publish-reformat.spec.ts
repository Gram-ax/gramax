import { expect } from "@playwright/test";
import { nextTempRepoName } from "@utils/gitlab";
import { gitTest as test } from "@web/fixtures/git.fixture";
import { ArticleEditorPom } from "@web/pom/editor.pom";
import { hookCatalogPage } from "@web/utils/hookPages";
import { ARTICLE_TITLE, catalogFiles, prepareLinkedCatalog, remoteCatalogUrl } from "../catalog-setup";

test.use({ isolated: false });
test.describe.configure({ mode: "serial" });

let catalogName: string;

/** An article in the layout that came before the standard, so a run has something to rewrite. */
const LOOSE = [
	"---",
	"title: Loose",
	"---",
	"",
	"-  Первый пункт",
	"   продолжение пункта",
	"-  Второй пункт",
	"",
].join("\n");

/**
 * The offered message is the value of the field, not its placeholder: `usePublish` calls it a
 * placeholder, but `CommitMsg` puts it into `value` whenever the person has typed nothing, and keeps
 * a constant "Comment" as the actual placeholder attribute. What a person sees is a field already
 * filled in, which is what the criterion asks for.
 */
const REFORMAT_MESSAGE = "Reformatting the catalog";

/**
 * What reformatting does around publishing: it recommends publishing first when there is something
 * unpublished, and afterwards offers a message that says what happened instead of a list of files
 * nobody wrote.
 *
 * A catalog with a repository behind it is what makes this testable at all -- neither the
 * recommendation nor the message exists without one.
 */
test.describe("publishing what reformatting changed", () => {
	test.beforeAll(async ({ sharedPage, basePage, startUrl }, testInfo) => {
		const catalogPage = await hookCatalogPage({ sharedPage, basePage, startUrl }, testInfo);
		const tempRepoName = nextTempRepoName(testInfo.workerIndex);
		catalogName = tempRepoName;
		await prepareLinkedCatalog(catalogPage, sharedPage, {
			name: catalogName,
			files: catalogFiles(tempRepoName, { "loose.md": LOOSE }),
		});

		const git = catalogPage.git();
		await git.assertNothingToPublish();
		await git.closePublish();
	});

	test("with unpublished edits the confirmation recommends publishing first", async ({ catalogPage, sharedPage }) => {
		await catalogPage.goto(remoteCatalogUrl(catalogName));
		await catalogPage.waitForLoad();

		// `rewrite` and not `setMarkdown`: the latter writes through the core, behind the command layer,
		// and the git index of the interface -- which is what decides whether there is anything
		// unpublished -- never hears about it.
		await new ArticleEditorPom(catalogPage).rewrite("A, и правка сверху");

		const git = catalogPage.git();
		await git.openPublish();
		await expect(git.publishTab.getByText(ARTICLE_TITLE, { exact: true })).toBeVisible({ timeout: 60_000 });
		await git.closePublish();

		await catalogPage.openCatalogSettings("Advanced");
		// A catalog with a repository has colleagues to warn: under the button and in the dialog.
		await expect(catalogPage.modal.getByText(/once your colleagues have published theirs/)).toBeVisible();
		await catalogPage.modal.getByRole("button", { name: "Reformat", exact: true }).click();

		const dialog = sharedPage.getByRole("alertdialog");
		await expect(dialog.getByText(/Publish your changes first/)).toBeVisible();
		await expect(dialog.getByText(/they may encounter conflicts when they sync/)).toBeVisible();
		await expect(dialog.getByRole("listitem")).toHaveText([
			"Ask everyone to publish their changes.",
			"Sync the catalog and reformat it.",
			"Publish the result and ask your colleagues to sync.",
		]);

		// The recommendation is not a refusal: reformatting is still one click away.
		await expect(dialog.getByRole("button", { name: "Reformat", exact: true })).toBeVisible();
		await dialog.getByRole("button", { name: "Publish…" }).click();

		await expect(catalogPage.git().publishTab).toBeVisible({ timeout: 30_000 });
	});

	test("after reformatting the publish panel offers a message that says so", async ({ catalogPage, sharedPage }) => {
		// The test before this one left the publish panel open over the page; every test here starts
		// from the article, so the status bar is where the page object expects it.
		await catalogPage.goto(remoteCatalogUrl(catalogName));
		await catalogPage.waitForLoad();

		const git = catalogPage.git();
		await git.publish("e2e: the edit that came before reformatting");

		await catalogPage.goto(remoteCatalogUrl(catalogName));
		await catalogPage.waitForLoad();

		await catalogPage.openCatalogSettings("Advanced");
		await catalogPage.modal.getByRole("button", { name: "Reformat", exact: true }).click();

		const dialog = sharedPage.getByRole("alertdialog");
		await dialog.getByRole("button", { name: "Reformat", exact: true }).click();
		await expect(dialog.getByText("The catalog is reformatted")).toBeVisible({ timeout: 60_000 });
		await dialog.getByRole("button", { name: "Close" }).click();

		await git.openPublish();
		await git.setDiffExtendedMode(true);
		await expect(git.commitMessageInput).toHaveValue(REFORMAT_MESSAGE, { timeout: 60_000 });
		await git.closePublish();
	});

	test("the offer survives a reload and goes away once published", async ({ catalogPage, sharedPage }) => {
		await catalogPage.goto(remoteCatalogUrl(catalogName));
		await catalogPage.waitForLoad();

		// The mark lives in browser storage, so a reload is what proves it is not held in memory.
		await sharedPage.reload();
		await catalogPage.waitForLoad();

		const git = catalogPage.git();
		await git.openPublish();
		await git.setDiffExtendedMode(true);
		await expect(git.commitMessageInput).toHaveValue(REFORMAT_MESSAGE, { timeout: 60_000 });

		await git.publish(REFORMAT_MESSAGE);
		await git.assertNothingToPublish();
		await git.closePublish();

		// Opening the panel shows the article as a diff: `?diff=1&oldScope=HEAD` goes into the URL and
		// stays there after the panel is closed, leaving a read-only view nobody can type into. Coming
		// back to the article is what leaves it -- a fresh navigation carries no sticky parameters.
		await catalogPage.goto(remoteCatalogUrl(catalogName));
		await catalogPage.waitForLoad();

		// The next edit is an ordinary one again, so the panel goes back to naming the files.
		await new ArticleEditorPom(catalogPage).rewrite("A, и еще одна правка");

		await git.openPublish();
		await git.setDiffExtendedMode(true);
		await expect(git.commitMessageInput).not.toHaveValue(REFORMAT_MESSAGE, { timeout: 60_000 });
	});
});
