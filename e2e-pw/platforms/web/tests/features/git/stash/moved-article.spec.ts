import { expect, type Page } from "@playwright/test";
import { GIT_CALL, GIT_SYNC, GIT_UI } from "@utils/budgets";
import { commitToRemote, type GitlabProject, nextTempRepoName } from "@utils/gitlab";
import { gitTest as test } from "@web/fixtures/git.fixture";
import { hookCatalogPage } from "@web/utils/hookPages";
import { remoteCatalogUrl } from "../catalog-setup";
import { readWorkdirFile, waitForIndexed, writeWorkdirFile } from "./stash-helpers";
import { prepareStashCatalog } from "./stash-setup";

test.use({ isolated: false });
test.describe.configure({ mode: "serial" });

const ARTICLE = "test.md";
const MOVED = "moved/test.md";
const MINE = "The release ships on Friday.";

let catalogName: string;
let project: GitlabProject;

const article = (body: string) => `---\ntitle: Test\n---\n\n${body}\n`;

const readMoves = async (page: Page) =>
	(
		JSON.parse(await readWorkdirFile(page, `${catalogName}/.git/gramax/conflicts.json`)) as {
			moves: Record<string, { oldPath: string }>;
		}
	).moves;

const moveMark = (page: Page) => page.locator(".article-move-mark > *");

test.describe("an article the repository moved", () => {
	test.beforeAll(async ({ sharedPage, basePage, startUrl }, testInfo) => {
		const catalogPage = await hookCatalogPage({ sharedPage, basePage, startUrl }, testInfo);
		const tempRepoName = nextTempRepoName(testInfo.workerIndex);
		catalogName = tempRepoName;
		project = await prepareStashCatalog(catalogPage, sharedPage, { name: catalogName });

		await catalogPage.git().assertCurrentBranch("master");
	});

	test("carries my unpublished edit to the new path and says where it came from", async ({
		catalogPage,
		sharedPage,
	}) => {
		await catalogPage.goto(remoteCatalogUrl(catalogName));
		await catalogPage.waitForLoad();

		await writeWorkdirFile(sharedPage, `${catalogName}/${ARTICLE}`, article(MINE));
		await waitForIndexed(sharedPage, `${catalogName}/${ARTICLE}`);
		await commitToRemote(
			project.id,
			[{ action: "move", filePath: MOVED, previousPath: ARTICLE }],
			"e2e: move the article",
		);

		await catalogPage.git().sync();

		await expect(async () => {
			expect(await readMoves(sharedPage)).toEqual({ [MOVED]: { oldPath: ARTICLE, path: MOVED } });
		}).toPass({ timeout: GIT_SYNC });
		expect(await readWorkdirFile(sharedPage, `${catalogName}/${MOVED}`)).toContain(MINE);

		await catalogPage.goto(remoteCatalogUrl(catalogName));
		await catalogPage.waitForLoad();

		await expect(moveMark(sharedPage).first()).toBeVisible({ timeout: GIT_UI });
		// What the mark says, not only that something is there: the old path is the one thing the reader
		// is told, and it lives in the window the mark opens, not in the stripe itself.
		await moveMark(sharedPage).first().click();
		await expect(sharedPage.getByRole("dialog").filter({ hasText: ARTICLE }).first()).toBeVisible({
			timeout: GIT_UI,
		});
		await sharedPage.keyboard.press("Escape");

		const gap = await sharedPage.evaluate(() => {
			const mark = document.querySelector(".article-move-mark > *");
			const text = document.querySelector(".article-body .ProseMirror > *");
			if (!mark || !text) return null;
			return text.getBoundingClientRect().left - mark.getBoundingClientRect().left;
		});
		expect(gap).toBeGreaterThan(0);
		expect(gap).toBeLessThan(32);
	});

	test("publishing closes the episode and takes the mark down", async ({ catalogPage, sharedPage }) => {
		await catalogPage.goto(remoteCatalogUrl(catalogName));
		await catalogPage.waitForLoad();
		await expect(moveMark(sharedPage).first()).toBeVisible({ timeout: GIT_UI });

		await catalogPage.git().publish("e2e: publish the moved article");

		await expect(async () => {
			expect(await readMoves(sharedPage)).toEqual({});
		}).toPass({ timeout: GIT_CALL });
		await expect(moveMark(sharedPage)).toBeHidden({ timeout: GIT_UI });
	});
});
