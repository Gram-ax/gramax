import { expect, type Page } from "@playwright/test";
import { evaluateOnApp } from "@utils/app";
import { GIT_CALL, GIT_SYNC, GIT_UI } from "@utils/budgets";
import { commitToRemote, type GitlabProject, nextTempRepoName } from "@utils/gitlab";
import { gitTest as test } from "@web/fixtures/git.fixture";
import type CatalogPage from "@web/pom/catalog.page";
import { hookCatalogPage } from "@web/utils/hookPages";
import { remoteCatalogUrl } from "../catalog-setup";
import {
	deleteWorkdirFile,
	readArticleStatus,
	readRepoState,
	readWorkdirFile,
	waitForIndexed,
	writeWorkdirBytes,
	writeWorkdirFile,
} from "./stash-helpers";
import { prepareStashCatalog } from "./stash-setup";

/**
 * One sync that carries every kind of conflict an article can sit next to: an article I deleted and a
 * colleague edited, a title both sides renamed, and a picture both sides replaced. Each of them alone
 * resolves; together they used to leave the title in markers, the deleted article marked after
 * "keep mine everywhere", and the picture holding the catalog in the old conflict window.
 */

test.use({ isolated: false });
test.describe.configure({ mode: "serial" });

// First by name, so every other conflict is taken in after it.
const DELETED = "aaa-deleted.md";
const TITLED = "zagolovok.md";
const PICTURE = "pic.png";

const KEEP_MINE_EVERYWHERE = "Keep my version in all conflicts";
const CONFLICT_ACTIONS = "Resolve catalog conflicts";

const BASE_PNG = [137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 1, 1];
const MINE_PNG = [137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 2, 2];
const INCOMING_PNG = [137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 3, 3];
const base64 = (bytes: number[]) => Buffer.from(bytes).toString("base64");

let catalogName: string;
let project: GitlabProject;

const path = (file: string) => `${catalogName}/${file}`;
const titled = (title: string) => `---\ntitle: ${title}\n---\n\nA body neither side touches.\n`;
const deleted = (text: string) => `---\ntitle: Deleted\n---\n\n${text}\n`;

type Manifest = { files: Record<string, { deleteOnFinish?: boolean; unresolvedCount: number }> };

const readManifest = async (page: Page): Promise<Manifest> =>
	JSON.parse(await readWorkdirFile(page, path(".git/gramax/conflicts.json"))) as Manifest;

const openCatalog = async (catalogPage: CatalogPage) => {
	await catalogPage.goto(remoteCatalogUrl(catalogName));
	await expect(catalogPage.git().syncTrigger).toBeVisible({ timeout: GIT_UI });
};

test.describe("a sync with an article deleted here, a renamed title and a replaced picture", () => {
	test.beforeAll(async ({ sharedPage, basePage, startUrl }, testInfo) => {
		const catalogPage = await hookCatalogPage({ sharedPage, basePage, startUrl }, testInfo);
		catalogName = nextTempRepoName(testInfo.workerIndex);
		project = await prepareStashCatalog(catalogPage, sharedPage, { name: catalogName });

		await commitToRemote(
			project.id,
			[
				{ action: "create", content: deleted("Base."), filePath: DELETED },
				{ action: "create", content: titled("Base title"), filePath: TITLED },
				{ action: "create", content: base64(BASE_PNG), encoding: "base64", filePath: PICTURE },
			],
			"e2e: the files the sync will conflict on",
		);
		await catalogPage.git().sync();
		await expect(async () => {
			expect(await readWorkdirFile(sharedPage, path(TITLED))).toContain("Base title");
		}).toPass({ timeout: GIT_SYNC });

		await deleteWorkdirFile(sharedPage, path(DELETED));
		await writeWorkdirFile(sharedPage, path(TITLED), titled("Mine title"));
		await writeWorkdirBytes(sharedPage, path(PICTURE), MINE_PNG);
		await waitForIndexed(sharedPage, path(DELETED), path(TITLED), path(PICTURE));

		await commitToRemote(
			project.id,
			[
				{ action: "update", content: deleted("Edited by a colleague."), filePath: DELETED },
				{ action: "update", content: titled("Incoming title"), filePath: TITLED },
				{ action: "update", content: base64(INCOMING_PNG), encoding: "base64", filePath: PICTURE },
			],
			"e2e: the colleague's side",
		);

		await catalogPage.git().sync();
		await expect(catalogPage.git().syncConflictAlert).toBeVisible({ timeout: GIT_SYNC });
		await catalogPage.git().syncConflictAlert.getByRole("button", { name: "Resolve conflict" }).click();
		await expect(catalogPage.git().syncConflictAlert).toBeHidden({ timeout: GIT_UI });
	});

	test("the title after the deleted article is taken into the article, not left in markers", async ({
		sharedPage,
	}) => {
		await expect(async () => {
			expect(await readWorkdirFile(sharedPage, path(TITLED))).not.toContain("<<<<<<<");
			expect((await readManifest(sharedPage)).files[TITLED]?.unresolvedCount).toBeGreaterThan(0);
		}).toPass({ timeout: GIT_CALL });
	});

	test("opening the catalog again does not bring the conflict window back", async ({ catalogPage, sharedPage }) => {
		await catalogPage.goto("/");
		await openCatalog(catalogPage);
		// What the window opens on: a deferred answer is the one the catalog-open check lets pass.
		const mergeData = await evaluateOnApp(
			sharedPage,
			async (name: string) => {
				const commands = await window.debug.commands();
				return await commands.versionControl.mergeConflict.getMergeData.do({ catalogName: name });
			},
			catalogName,
		);
		expect(mergeData).toMatchObject({ deferred: true, ok: false });
		await catalogPage.waitForLoad();

		await expect(catalogPage.git().syncConflictAlert).toBeHidden();
		await expect(catalogPage.git().conflictResolver).toBeHidden();
	});

	test("keeping mine everywhere settles the article deleted here too", async ({ catalogPage, sharedPage }) => {
		await openCatalog(catalogPage);
		const git = catalogPage.git();
		await git.openPublish();
		await git.publishTab.getByRole("button", { name: CONFLICT_ACTIONS }).click();
		await sharedPage.getByRole("menuitem", { name: KEEP_MINE_EVERYWHERE }).click();

		await expect(async () => {
			const record = (await readManifest(sharedPage)).files[DELETED];
			expect(record?.deleteOnFinish ?? record === undefined).toBe(true);
			expect((await readRepoState(sharedPage, catalogName)).value).toBe("default");
		}).toPass({ timeout: GIT_CALL });
		await expect(git.publishTab.getByTestId("catalog-conflicts")).toBeHidden({ timeout: GIT_CALL });
		await expect
			.poll(() => readArticleStatus(sharedPage, catalogName, DELETED), { timeout: GIT_CALL })
			.not.toBe("conflict");
	});
});
