import { expect } from "@playwright/test";
import { GIT_PUBLISH, GIT_SYNC } from "@utils/budgets";
import { commitToRemote, type GitlabProject, nextTempRepoName } from "@utils/gitlab";
import { gitTest as test } from "@web/fixtures/git.fixture";
import { hookCatalogPage } from "@web/utils/hookPages";
import { remoteCatalogUrl } from "../catalog-setup";
import {
	listRepoStashes,
	openRepository,
	readHeadCommit,
	readRepoState,
	readWorkdirFile,
	setCommitHeadBefore,
	waitForIndexed,
	writeWorkdirFile,
} from "./stash-helpers";
import { prepareStashCatalog } from "./stash-setup";

test.use({ isolated: false });
test.describe.configure({ mode: "serial" });

// Not an article: an article conflict is taken into the document and the state goes back to `default`.
const FILE = ".gitignore";
const LOCAL_EDIT = "*.tmp\n*.local\n";
const REMOTE_EDIT = "*.tmp\n*.remote\n";

let catalogName: string;
let project: GitlabProject;
let stashHash: string;

const path = () => `${catalogName}/${FILE}`;

test.describe("aborting a sync conflict whose stash cannot be put back", () => {
	test.beforeAll(async ({ sharedPage, basePage, startUrl }, testInfo) => {
		const catalogPage = await hookCatalogPage({ sharedPage, basePage, startUrl }, testInfo);
		const tempRepoName = nextTempRepoName(testInfo.workerIndex);
		catalogName = tempRepoName;
		project = await prepareStashCatalog(catalogPage, sharedPage, { name: catalogName });

		await catalogPage.git().assertCurrentBranch("master");
	});

	// One case: the reopened dialog lives in the page that aborted, and the next case starts on the home page.
	test("a failed replay reopens the conflict dialog, and cancelling it again leaves no markers and no stash", async ({
		catalogPage,
		sharedPage,
	}) => {
		// Both edits before the catalog opens, as in `sync-stash-conflict`: a toolbar sync races the check on opening.
		await openRepository(sharedPage, catalogName);
		await writeWorkdirFile(sharedPage, path(), LOCAL_EDIT);
		await waitForIndexed(sharedPage, path());
		await commitToRemote(
			project.id,
			[{ action: "update", content: REMOTE_EDIT, filePath: FILE }],
			"e2e: conflicting remote edit outside an article",
		);

		await catalogPage.goto(remoteCatalogUrl(catalogName));
		await catalogPage.waitForLoad();
		const git = catalogPage.git();
		await git.confirmSyncPrompt();
		await expect(git.syncConflictAlert).toBeVisible({ timeout: GIT_SYNC });

		const conflicted = await readRepoState(sharedPage, catalogName);
		expect(conflicted.value).toBe("stashConflict");
		stashHash = conflicted.stashHash!;

		await setCommitHeadBefore(sharedPage, catalogName, await readHeadCommit(sharedPage, catalogName));

		// Not `abortConflict`: the same alert comes back, so waiting for it to hide races the reopen.
		await git.syncConflictAlert.getByRole("button", { name: "Cancel" }).click();
		await expect(
			git.syncConflictAlert.getByText("Your local changes could not be restored without a conflict"),
		).toBeVisible({ timeout: GIT_PUBLISH });

		expect((await readRepoState(sharedPage, catalogName)).value).toBe("stashConflict");
		expect(await listRepoStashes(sharedPage, catalogName)).toContain(stashHash);

		await git.abortConflict();

		await expect(async () => {
			expect((await readRepoState(sharedPage, catalogName)).value).toBe("default");
		}).toPass({ timeout: 60_000 });

		expect(await readWorkdirFile(sharedPage, path())).toBe(REMOTE_EDIT);
		expect(await listRepoStashes(sharedPage, catalogName)).not.toContain(stashHash);
	});
});
