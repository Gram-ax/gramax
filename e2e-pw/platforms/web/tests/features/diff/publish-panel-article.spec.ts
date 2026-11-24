import { expect, type Page } from "@playwright/test";
import { GIT_CALL, GIT_SYNC, GIT_UI } from "@utils/budgets";
import { commitToRemote, type GitlabProject, nextTempRepoName } from "@utils/gitlab";
import { gitTest as test } from "@web/fixtures/git.fixture";
import { conflictPanel, conflictVersion } from "@web/pom/conflict-panel.pom";
import { ArticleEditorPom } from "@web/pom/editor.pom";
import { diffPanel } from "@web/utils/diffSeam";
import { hookCatalogPage } from "@web/utils/hookPages";
import { ARTICLE, catalogFiles, prepareLinkedCatalog, remoteCatalogUrl } from "../git/catalog-setup";
import { waitForIndexed, writeWorkdirFile } from "../git/stash/stash-helpers";
import { prepareStashCatalog } from "../git/stash/stash-setup";

test.use({ isolated: false });
test.describe.configure({ mode: "serial" });

const OTHER = "other";
const OTHER_TITLE = "Other";
const FIRST_EDIT = "Edited in the first article";
const OTHER_EDIT = "Edited in the other article";

let catalogName: string;

const diffMarks = (page: Page) =>
	page.evaluate(
		() =>
			document.querySelectorAll(
				".article-body .diff-inline-inserted, .article-body .diff-inline-replaced, .article-body .diff-deleted-block, .article-body [data-type='diff-line'] > *",
			).length,
	);

test.describe("the publish panel opens an article compared", () => {
	test.beforeAll(async ({ sharedPage, basePage, startUrl }, testInfo) => {
		const catalogPage = await hookCatalogPage({ sharedPage, basePage, startUrl }, testInfo);
		const tempRepoName = nextTempRepoName(testInfo.workerIndex);
		catalogName = tempRepoName;
		await prepareLinkedCatalog(catalogPage, sharedPage, {
			name: catalogName,
			files: catalogFiles(catalogName, {
				[`${OTHER}.md`]: `---\ntitle: ${OTHER_TITLE}\n---\n\nUntouched.\n`,
			}),
		});
		await catalogPage.git().closePublish();
	});

	test("clicking another article in the panel opens it with its changes marked", async ({
		catalogPage,
		sharedPage,
	}) => {
		const editor = new ArticleEditorPom(catalogPage);

		await catalogPage.goto(remoteCatalogUrl(catalogName, OTHER));
		await catalogPage.waitForLoad();
		await editor.rewrite(OTHER_EDIT);
		await editor.assertMarkdownContains(OTHER_EDIT);

		await catalogPage.goto(remoteCatalogUrl(catalogName));
		await catalogPage.waitForLoad();
		await editor.rewrite(FIRST_EDIT);
		await editor.assertMarkdownContains(FIRST_EDIT);

		const git = catalogPage.git();
		await git.openPublish();
		await expect(git.publishTab.getByText(OTHER_TITLE, { exact: true })).toBeVisible({ timeout: GIT_CALL });

		// The article that is open is compared as soon as the panel opens; the one clicked in the panel
		// has to arrive the same way, or the reader lands on a plain article and sees no changes at all.
		await expect(diffPanel(sharedPage)).toBeVisible({ timeout: GIT_CALL });

		await git.publishTab.getByText(OTHER_TITLE, { exact: true }).click();
		await expect(sharedPage.getByText(OTHER_EDIT, { exact: true })).toBeVisible({ timeout: GIT_CALL });

		await expect(diffPanel(sharedPage)).toBeVisible({ timeout: GIT_CALL });
		await expect.poll(() => diffMarks(sharedPage), { timeout: GIT_UI }).toBeGreaterThan(0);
	});
});

test.describe("the publish panel opens a conflicted article compared", () => {
	let conflictCatalog: string;
	let project: GitlabProject;

	const article = (title: string, body: string) => `---\ntitle: ${title}\n---\n\n${body}\n`;
	const MINE_TITLE = "Test, renamed by me";
	const THEIR_TITLE = "Test, renamed in the repository";

	test.beforeAll(async ({ sharedPage, basePage, startUrl }, testInfo) => {
		const catalogPage = await hookCatalogPage({ sharedPage, basePage, startUrl }, testInfo);
		const tempRepoName = nextTempRepoName(testInfo.workerIndex);
		conflictCatalog = tempRepoName;
		project = await prepareStashCatalog(catalogPage, sharedPage, { name: conflictCatalog });

		await catalogPage.goto(remoteCatalogUrl(conflictCatalog));
		await catalogPage.waitForLoad();

		await writeWorkdirFile(
			sharedPage,
			`${conflictCatalog}/${ARTICLE}.md`,
			article(MINE_TITLE, "The release ships on Friday."),
		);
		await waitForIndexed(sharedPage, `${conflictCatalog}/${ARTICLE}.md`);
		await commitToRemote(
			project.id,
			[
				{
					action: "update",
					content: article(THEIR_TITLE, "The release ships on Monday."),
					filePath: `${ARTICLE}.md`,
				},
			],
			"e2e: change the same line in the repository",
		);

		await catalogPage.git().sync();
		await expect(catalogPage.git().syncConflictAlert).toBeVisible({ timeout: GIT_SYNC });
		await catalogPage.git().syncConflictAlert.getByRole("button", { name: "Resolve conflict" }).click();
	});

	test("the conflicted article arrives compared, with its conflict on the gutter", async ({
		catalogPage,
		sharedPage,
	}) => {
		await catalogPage.goto(remoteCatalogUrl(conflictCatalog, "other"));
		await catalogPage.waitForLoad();

		const git = catalogPage.git();
		await git.publishTrigger.click();
		await expect(git.publishTab).toBeVisible({ timeout: GIT_UI });
		await git.publishTab.getByText(MINE_TITLE, { exact: true }).click();

		await expect(sharedPage.getByRole("button", { exact: true, name: "Conflict" }).first()).toBeVisible({
			timeout: GIT_UI,
		});
		await expect(diffPanel(sharedPage)).toBeVisible({ timeout: GIT_UI });

		// A decision and a change on the same block would draw two stripes in one place, and the one
		// underneath cannot be clicked — the conflict is the one that must stay.
		const positions = await sharedPage.evaluate(() =>
			[...document.querySelectorAll('[data-type="diff-line"]')].map((line) => (line as HTMLElement).dataset.from),
		);
		expect(new Set(positions).size).toBe(positions.length);

		// Undecided, a conflict is compared as nothing: the text it holds reads neither as added nor as deleted.
		const marksInConflict = await sharedPage.evaluate(
			() =>
				document.querySelectorAll(
					"[data-git-conflict] .diff-inline-inserted, [data-git-conflict] .diff-inline-replaced, [data-git-conflict] .diff-inline-deleted, [data-git-conflict] .diff-added",
				).length,
		);
		expect(marksInConflict).toBe(0);

		await sharedPage.getByRole("button", { exact: true, name: "Conflict" }).first().click();
		await expect(conflictVersion(conflictPanel(sharedPage), "mine")).toBeVisible({ timeout: GIT_UI });
	});
});
