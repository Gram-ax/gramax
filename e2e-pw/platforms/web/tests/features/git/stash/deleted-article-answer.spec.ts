import { expect, type Page } from "@playwright/test";
import { GIT_CALL, GIT_SYNC, GIT_UI } from "@utils/budgets";
import { commitToRemote, type GitlabProject, nextTempRepoName, readRemoteFile, remoteFileExists } from "@utils/gitlab";
import { gitTest as test } from "@web/fixtures/git.fixture";
import type CatalogPage from "@web/pom/catalog.page";
import { chooseConflictVersion, closeConflictPanel, conflictPanel } from "@web/pom/conflict-panel.pom";
import { hookCatalogPage } from "@web/utils/hookPages";
import { remoteCatalogUrl } from "../catalog-setup";
import { deleteWorkdirFile, fileExists, readWorkdirFile, waitForIndexed, writeWorkdirFile } from "./stash-helpers";
import { OTHER_ARTICLE, OTHER_ARTICLE_TITLE, prepareStashCatalog } from "./stash-setup";

/**
 * An article one side deleted and the other changed, answered in the article: kept or let go, and
 * changed again. One sync raises both directions and an unrelated edit beside them.
 */

test.use({ isolated: false });
test.describe.configure({ mode: "serial" });

const GONE = "gone.md";
const MINE_DELETED = "mydel.md";
const OTHER = `${OTHER_ARTICLE}.md`;
const LET_GO = "This article will be deleted when the changes are published";

let catalogName: string;
let project: GitlabProject;

const path = (file: string) => `${catalogName}/${file}`;
const article = (title: string, text: string) => `---\ntitle: ${title}\n---\n\n${text}\n`;

type Manifest = { files: Record<string, { deleteOnFinish?: boolean; unresolvedCount: number }> };

const readManifest = async (page: Page): Promise<Manifest> =>
	JSON.parse(await readWorkdirFile(page, path(".git/gramax/conflicts.json"))) as Manifest;

const stripe = (page: Page, name: "Conflict" | "Conflict resolved") =>
	page.getByRole("button", { exact: true, name }).first();

const openArticle = async (catalogPage: CatalogPage, slug: string) => {
	await catalogPage.goto(remoteCatalogUrl(catalogName, slug));
	await catalogPage.waitForLoad();
	await catalogPage.git().closePublish();
};

const answer = async (page: Page, from: "Conflict" | "Conflict resolved", version: "mine" | "incoming") => {
	await expect(stripe(page, from)).toBeVisible({ timeout: GIT_UI });
	await stripe(page, from).click();
	await expect(conflictPanel(page)).toBeVisible({ timeout: GIT_UI });
	await chooseConflictVersion(conflictPanel(page), version);
	await closeConflictPanel(page);
};

test.describe("an article deleted on one side and changed on the other", () => {
	test.beforeAll(async ({ sharedPage, basePage, startUrl }, testInfo) => {
		const catalogPage = await hookCatalogPage({ sharedPage, basePage, startUrl }, testInfo);
		catalogName = nextTempRepoName(testInfo.workerIndex);
		project = await prepareStashCatalog(catalogPage, sharedPage, { name: catalogName });

		await commitToRemote(
			project.id,
			[
				{ action: "create", content: article("Gone", "Base."), filePath: GONE },
				{ action: "create", content: article("Mydel", "Base."), filePath: MINE_DELETED },
			],
			"e2e: the articles the sync will conflict on",
		);
		await catalogPage.git().sync();
		await expect.poll(() => fileExists(sharedPage, path(MINE_DELETED)), { timeout: GIT_SYNC }).toBe(true);

		await writeWorkdirFile(sharedPage, path(GONE), article("Gone", "Kept here."));
		await deleteWorkdirFile(sharedPage, path(MINE_DELETED));
		await writeWorkdirFile(
			sharedPage,
			path(OTHER),
			article(OTHER_ARTICLE_TITLE, "Published beside the conflicts."),
		);
		await waitForIndexed(sharedPage, path(GONE), path(MINE_DELETED), path(OTHER));
		await commitToRemote(
			project.id,
			[
				{ action: "delete", filePath: GONE },
				{ action: "update", content: article("Mydel", "Edited by a colleague."), filePath: MINE_DELETED },
			],
			"e2e: the colleague's side",
		);

		await catalogPage.git().sync();
		await expect(catalogPage.git().syncConflictAlert).toBeVisible({ timeout: GIT_SYNC });
		await catalogPage.git().syncConflictAlert.getByRole("button", { name: "Resolve conflict" }).click();
		await expect(catalogPage.git().syncConflictAlert).toBeHidden({ timeout: GIT_UI });
	});

	test("open conflicts wait unticked in the publish panel while the rest goes out", async ({ catalogPage }) => {
		await openArticle(catalogPage, OTHER_ARTICLE);
		const git = catalogPage.git();
		await git.openPublish();

		await expect(git.publishTab.getByRole("checkbox", { name: "Gone" })).not.toBeChecked({ timeout: GIT_CALL });
		await expect(git.publishTab.getByRole("checkbox", { name: "Mydel" })).not.toBeChecked();
		await expect(git.publishTab.getByRole("checkbox", { name: OTHER_ARTICLE_TITLE })).toBeChecked();

		await git.publish();
		expect(await readRemoteFile(project.id, OTHER)).toContain("Published beside the conflicts.");
		expect(await remoteFileExists(project.id, GONE)).toBe(false);
	});

	test("a kept article stays marked, and the answer can be changed both ways", async ({
		catalogPage,
		sharedPage,
	}) => {
		await openArticle(catalogPage, "gone");
		await answer(sharedPage, "Conflict", "mine");

		await expect(stripe(sharedPage, "Conflict resolved")).toBeVisible({ timeout: GIT_CALL });
		await expect(sharedPage.getByText(LET_GO)).toBeHidden();
		expect((await readManifest(sharedPage)).files[GONE]?.deleteOnFinish).toBe(false);

		await answer(sharedPage, "Conflict resolved", "incoming");
		await expect(sharedPage.getByText(LET_GO)).toBeVisible({ timeout: GIT_CALL });
		expect((await readManifest(sharedPage)).files[GONE]?.deleteOnFinish).toBe(true);

		await answer(sharedPage, "Conflict resolved", "mine");
		await expect(sharedPage.getByText(LET_GO)).toBeHidden({ timeout: GIT_CALL });
		await expect(stripe(sharedPage, "Conflict resolved")).toBeVisible();
		expect(await fileExists(sharedPage, path(GONE))).toBe(true);
	});

	test("an article I deleted and let go leaves the repository when published", async ({
		catalogPage,
		sharedPage,
	}) => {
		await openArticle(catalogPage, "mydel");
		await answer(sharedPage, "Conflict", "mine");
		await expect(sharedPage.getByText(LET_GO)).toBeVisible({ timeout: GIT_CALL });

		await catalogPage.git().publish();

		expect(await remoteFileExists(project.id, MINE_DELETED)).toBe(false);
		expect(await fileExists(sharedPage, path(MINE_DELETED))).toBe(false);
		expect(await readRemoteFile(project.id, GONE)).toContain("Kept here.");
		expect((await readManifest(sharedPage)).files).toEqual({});
	});
});
