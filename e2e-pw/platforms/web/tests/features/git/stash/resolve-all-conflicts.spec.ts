import { expect, type Page } from "@playwright/test";
import { GIT_CALL, GIT_PUBLISH, GIT_SYNC, GIT_UI } from "@utils/budgets";
import { commitToRemote, type GitlabProject, nextTempRepoName, readRemoteFile, remoteFileExists } from "@utils/gitlab";
import { gitTest as test } from "@web/fixtures/git.fixture";
import type CatalogPage from "@web/pom/catalog.page";
import { hookCatalogPage } from "@web/utils/hookPages";
import { remoteCatalogUrl } from "../catalog-setup";
import { fileExists, readRepoState, readWorkdirFile, waitForIndexed, writeWorkdirFile } from "./stash-helpers";
import { prepareStashCatalog } from "./stash-setup";

/**
 * One answer from the publish panel against every kind of conflict a catalog can hold.
 *
 * The four kinds are stored in three different places — a body keeps its dispute in the text, a
 * property and a deletion keep theirs in the manifest alone, and a file that is not an article keeps
 * its own in the repository state. A bulk answer that only rewrites bodies leaves the other three
 * open while the reader is told everything was settled, and the publication that follows is refused
 * by git for paths it still holds unmerged.
 *
 * A test per bulk answer, a step per case: each case is the state the one before it left.
 */

test.use({ isolated: false });
test.describe.configure({ mode: "serial" });

const BODY = "body.md";
const PROPS = "props.md";
const GONE = "gone.md";
const IGNORE_FILE = ".gitignore";

const MINE = "The release ships on Friday.";
const INCOMING = "The release ships on Monday.";
const KEPT_EDIT = "Written here while the repository was deleting it.";
const MY_RULE = "*.tmp\n*.mine\n";
const THEIR_RULE = "*.tmp\n*.theirs\n";

const KEEP_MINE_EVERYWHERE = "Keep my version in all conflicts";
const TAKE_INCOMING_EVERYWHERE = "Take repository version in all conflicts";
const CONFLICT_ACTIONS = "Resolve catalog conflicts";

let catalogName: string;
let project: GitlabProject;

const path = (file: string) => `${catalogName}/${file}`;

const body = (text: string) => `---\ntitle: Body\n---\n\n${text}\n`;
const props = (description: string) =>
	`---\ndescription: ${description}\ntitle: Props\n---\n\nA body neither side touches.\n`;
const gone = (text: string) => `---\ntitle: Gone\n---\n\n${text}\n`;

type Manifest = {
	files: Record<
		string,
		{
			deleteOnFinish?: boolean;
			kind?: "article" | "file";
			properties: { key: string; decided?: string }[];
			unresolvedCount: number;
		}
	>;
};

const readManifest = async (page: Page): Promise<Manifest> =>
	JSON.parse(await readWorkdirFile(page, path(".git/gramax/conflicts.json"))) as Manifest;

/**
 * A catalog that still holds a repository conflict greets every open with the same dialog, and
 * nothing behind it — the footer included — answers while it is up.
 */
const openCatalog = async (catalogPage: CatalogPage, page: Page) => {
	const git = catalogPage.git();
	if (await git.syncTrigger.isVisible()) return;

	await catalogPage.goto(remoteCatalogUrl(catalogName));
	const alert = page.getByRole("alertdialog");
	await expect(alert.or(git.syncTrigger).first()).toBeVisible({ timeout: GIT_UI });
	if (!(await alert.isVisible())) return;

	await alert.getByRole("button", { name: "Resolve conflict" }).click();
	await expect(alert).toBeHidden({ timeout: GIT_UI });
};

test.describe("the publish panel answers every kind of conflict at once", () => {
	test.beforeAll(async ({ sharedPage, basePage, startUrl }, testInfo) => {
		const catalogPage = await hookCatalogPage({ sharedPage, basePage, startUrl }, testInfo);
		const tempRepoName = nextTempRepoName(testInfo.workerIndex);
		catalogName = tempRepoName;
		project = await prepareStashCatalog(catalogPage, sharedPage, { name: catalogName });

		await commitToRemote(
			project.id,
			[
				{ action: "create", content: body("The release ships in autumn."), filePath: BODY },
				{ action: "create", content: props("Base"), filePath: PROPS },
				{ action: "create", content: gone("An article the repository is about to retire."), filePath: GONE },
			],
			"e2e: the articles a conflict will be raised on",
		);
		await catalogPage.git().sync();

		await expect(async () => {
			expect(await readWorkdirFile(sharedPage, path(BODY))).toContain("autumn");
			expect(await readWorkdirFile(sharedPage, path(GONE))).toContain("retire");
		}).toPass({ timeout: GIT_SYNC });
	});

	test("keeping mine everywhere settles a body, a property, a deletion and a plain file, and they publish", async ({
		catalogPage,
		sharedPage,
	}) => {
		await test.step("one sync leaves a body, a property, a deletion and a plain file in dispute", async () => {
			// Inside the catalog before the write: a successful sync ends in a page reload, and a write
			// evaluated into a page that is reloading reaches nothing.
			await openCatalog(catalogPage, sharedPage);

			await writeWorkdirFile(sharedPage, path(BODY), body(MINE));
			await writeWorkdirFile(sharedPage, path(PROPS), props("Mine"));
			await writeWorkdirFile(sharedPage, path(GONE), gone(KEPT_EDIT));
			await writeWorkdirFile(sharedPage, path(IGNORE_FILE), MY_RULE);
			await waitForIndexed(sharedPage, path(BODY), path(PROPS), path(GONE), path(IGNORE_FILE));

			await commitToRemote(
				project.id,
				[
					{ action: "update", content: body(INCOMING), filePath: BODY },
					{ action: "update", content: props("Theirs"), filePath: PROPS },
					{ action: "delete", filePath: GONE },
					{ action: "update", content: THEIR_RULE, filePath: IGNORE_FILE },
				],
				"e2e: one sync, four kinds of conflict",
			);

			await catalogPage.git().sync();
			await expect(catalogPage.git().syncConflictAlert).toBeVisible({ timeout: GIT_SYNC });
			await catalogPage.git().syncConflictAlert.getByRole("button", { name: "Resolve conflict" }).click();
			await expect(catalogPage.git().syncConflictAlert).toBeHidden({ timeout: GIT_UI });

			// Three articles are taken into the manifest; the file beside them is never ingested and keeps
			// the repository in its conflict state, which is the fourth place a dispute can hide in.
			await expect(async () => {
				const manifest = await readManifest(sharedPage);
				expect(manifest.files[BODY]?.unresolvedCount).toBe(1);
				expect(manifest.files[PROPS]?.properties.map((entry) => entry.key)).toEqual(["description"]);
				expect(manifest.files[GONE]).toBeTruthy();
				expect(manifest.files[IGNORE_FILE]?.kind).toBe("file");
			}).toPass({ timeout: GIT_CALL });

			const state = await readRepoState(sharedPage, catalogName);
			expect(state.conflictPaths).toContainEqual(expect.stringContaining(IGNORE_FILE));
		});

		await test.step("keeping mine everywhere answers all four, not only the bodies", async () => {
			await openCatalog(catalogPage, sharedPage);
			const git = catalogPage.git();
			await git.openPublish();

			await git.publishTab.getByRole("button", { name: CONFLICT_ACTIONS }).click();
			await sharedPage.getByRole("menuitem", { name: KEEP_MINE_EVERYWHERE }).click();

			// The row counts the articles in dispute; it goes when the last of them does.
			await expect(git.publishTab.getByTestId("catalog-conflicts")).toBeHidden({ timeout: GIT_CALL });

			// The plain file is answered last, and answering it ends the operation: until the repository is out of
			// its conflict state the files below can still hold what the answer has not reached yet. The row and
			// the manifest go earlier — the row counts articles only, and the manifest is written first.
			await expect(async () => {
				expect((await readRepoState(sharedPage, catalogName)).value).toBe("default");
			}).toPass({ timeout: GIT_CALL });

			await expect(async () => {
				const manifest = await readManifest(sharedPage);
				expect(manifest.files[BODY]?.unresolvedCount).toBe(0);
				expect(manifest.files[PROPS]?.properties.filter((entry) => !entry.decided)).toEqual([]);
				// Kept, and still answerable until the publication finishes the operation.
				expect(manifest.files[GONE]?.deleteOnFinish).toBe(false);
			}).toPass({ timeout: GIT_CALL });

			// Every kind answered the same way, each in the place it is stored.
			const bodyFile = await readWorkdirFile(sharedPage, path(BODY));
			expect.soft(bodyFile).not.toContain("<<<<<<<");
			expect.soft(bodyFile).toContain(MINE);
			expect.soft(await readWorkdirFile(sharedPage, path(PROPS))).toContain("description: Mine");
			expect.soft(await readWorkdirFile(sharedPage, path(GONE))).toContain(KEPT_EDIT);
			expect.soft(await readWorkdirFile(sharedPage, path(IGNORE_FILE))).toBe(MY_RULE);
		});

		await test.step("and the publication goes through, because git holds nothing unmerged", async () => {
			await openCatalog(catalogPage, sharedPage);

			await catalogPage.git().publish("e2e: publish what one answer settled");

			// A path left unmerged is a commit that cannot be made, whichever place its dispute was in.
			await expect(async () => {
				expect(await readRemoteFile(project.id, BODY)).toContain(MINE);
				expect(await readRemoteFile(project.id, PROPS)).toContain("description: Mine");
				expect(await readRemoteFile(project.id, IGNORE_FILE)).toBe(MY_RULE);
				expect(await remoteFileExists(project.id, GONE)).toBe(true);
			}).toPass({ timeout: GIT_PUBLISH });

			await expect(async () => {
				expect((await readManifest(sharedPage)).files).toEqual({});
			}).toPass({ timeout: GIT_PUBLISH });
		});
	});
});

/**
 * The other half of the same menu, and the half that actually has work to do: taking the repository
 * version has to delete the article the repository deleted, overwrite a body, take a property key
 * and settle a file that is not an article. "Keep mine" can get away with leaving a file alone.
 */
test.describe("the publish panel takes the repository version of every kind at once", () => {
	test.beforeAll(async ({ sharedPage, basePage, startUrl }, testInfo) => {
		const catalogPage = await hookCatalogPage({ sharedPage, basePage, startUrl }, testInfo);
		const tempRepoName = nextTempRepoName(testInfo.workerIndex);
		catalogName = tempRepoName;
		project = await prepareStashCatalog(catalogPage, sharedPage, { name: catalogName });

		await commitToRemote(
			project.id,
			[
				{ action: "create", content: body("The release ships in autumn."), filePath: BODY },
				{ action: "create", content: props("Base"), filePath: PROPS },
				{ action: "create", content: gone("An article the repository is about to retire."), filePath: GONE },
			],
			"e2e: the articles a conflict will be raised on",
		);
		await catalogPage.git().sync();

		await expect(async () => {
			expect(await readWorkdirFile(sharedPage, path(BODY))).toContain("autumn");
			expect(await readWorkdirFile(sharedPage, path(GONE))).toContain("retire");
		}).toPass({ timeout: GIT_SYNC });
	});

	test("taking the repository version everywhere settles the same four kinds, and the deletion goes with the publication", async ({
		catalogPage,
		sharedPage,
	}) => {
		await test.step("one sync leaves the same four kinds in dispute", async () => {
			await openCatalog(catalogPage, sharedPage);

			await writeWorkdirFile(sharedPage, path(BODY), body(MINE));
			await writeWorkdirFile(sharedPage, path(PROPS), props("Mine"));
			await writeWorkdirFile(sharedPage, path(GONE), gone(KEPT_EDIT));
			await writeWorkdirFile(sharedPage, path(IGNORE_FILE), MY_RULE);
			await waitForIndexed(sharedPage, path(BODY), path(PROPS), path(GONE), path(IGNORE_FILE));

			await commitToRemote(
				project.id,
				[
					{ action: "update", content: body(INCOMING), filePath: BODY },
					{ action: "update", content: props("Theirs"), filePath: PROPS },
					{ action: "delete", filePath: GONE },
					{ action: "update", content: THEIR_RULE, filePath: IGNORE_FILE },
				],
				"e2e: one sync, four kinds of conflict",
			);

			await catalogPage.git().sync();
			await expect(catalogPage.git().syncConflictAlert).toBeVisible({ timeout: GIT_SYNC });
			await catalogPage.git().syncConflictAlert.getByRole("button", { name: "Resolve conflict" }).click();
			await expect(catalogPage.git().syncConflictAlert).toBeHidden({ timeout: GIT_UI });

			await expect(async () => {
				expect((await readManifest(sharedPage)).files[BODY]?.unresolvedCount).toBe(1);
			}).toPass({ timeout: GIT_CALL });
		});

		await test.step("taking the repository version answers all four, the deletion included", async () => {
			await openCatalog(catalogPage, sharedPage);
			const git = catalogPage.git();
			await git.openPublish();

			await git.publishTab.getByRole("button", { name: CONFLICT_ACTIONS }).click();
			await sharedPage.getByRole("menuitem", { name: TAKE_INCOMING_EVERYWHERE }).click();

			await expect(git.publishTab.getByTestId("catalog-conflicts")).toBeHidden({ timeout: GIT_CALL });
			// The operation ends with the plain file, after the row and the manifest; the files are read after it.
			await expect(async () => {
				expect((await readRepoState(sharedPage, catalogName)).value).toBe("default");
			}).toPass({ timeout: GIT_CALL });

			await expect(async () => {
				const manifest = await readManifest(sharedPage);
				expect(manifest.files[BODY]?.unresolvedCount).toBe(0);
				expect(manifest.files[PROPS]?.properties.filter((entry) => !entry.decided)).toEqual([]);
				// The repository deleted it, so the answer is to let it go — recorded, not yet carried out.
				expect(manifest.files[GONE]?.deleteOnFinish).toBe(true);
			}).toPass({ timeout: GIT_CALL });

			const bodyFile = await readWorkdirFile(sharedPage, path(BODY));
			expect.soft(bodyFile).not.toContain("<<<<<<<");
			expect.soft(bodyFile).toContain(INCOMING);
			expect.soft(await readWorkdirFile(sharedPage, path(PROPS))).toContain("description: Theirs");
			expect.soft(await readWorkdirFile(sharedPage, path(IGNORE_FILE))).toBe(THEIR_RULE);
		});

		await test.step("and the article the repository deleted is gone once it is published", async () => {
			await openCatalog(catalogPage, sharedPage);

			await catalogPage.git().publish("e2e: publish the repository version of everything");

			await expect(async () => {
				expect(await readRemoteFile(project.id, BODY)).toContain(INCOMING);
				expect(await readRemoteFile(project.id, PROPS)).toContain("description: Theirs");
				expect(await remoteFileExists(project.id, GONE)).toBe(false);
			}).toPass({ timeout: GIT_PUBLISH });

			await expect(async () => {
				expect(await fileExists(sharedPage, path(GONE))).toBe(false);
			}).toPass({ timeout: GIT_PUBLISH });
		});
	});
});
