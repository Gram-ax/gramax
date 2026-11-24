import { expect, type Page } from "@playwright/test";
import { evaluateOnApp } from "@utils/app";
import { GIT_CALL, GIT_PUBLISH, GIT_SYNC, GIT_UI } from "@utils/budgets";
import { commitToRemote, type GitlabProject, nextTempRepoName, readRemoteFile, remoteFileExists } from "@utils/gitlab";
import { gitTest as test } from "@web/fixtures/git.fixture";
import type CatalogPage from "@web/pom/catalog.page";
import {
	type ConflictVersion,
	chooseConflictVersion,
	closeConflictPanel,
	conflictPanel,
	conflictVersion,
	takeSettingsVersion,
} from "@web/pom/conflict-panel.pom";
import { ArticleEditorPom } from "@web/pom/editor.pom";
import { hookCatalogPage } from "@web/utils/hookPages";
import { remoteCatalogUrl } from "../catalog-setup";
import {
	fileExists,
	listRepoStashes,
	readArticleStatus,
	readWorkdirFile,
	waitForIndexed,
	writeWorkdirFile,
} from "./stash-helpers";
import { prepareStashCatalog } from "./stash-setup";

/**
 * One conflict, from the sync that raises it to the publication that settles it.
 *
 * The cases around it each prove one step; this one is here for the seams between the steps. Four
 * things hold a piece of the same state — the manifest holds the decisions, `refs/stash` holds the
 * way back, git's index holds the paths unmerged, and three different readers answer "is this still
 * conflicted": the navigation, the publish panel's rows and its footer. Each has been right on its
 * own while the set of them disagreed, and the publication at the end is where a disagreement stops
 * being cosmetic: a path git still holds unmerged is a commit that cannot be made.
 *
 * One test, a step per case: every case is the state the one before it left.
 */

test.use({ isolated: false });
test.describe.configure({ mode: "serial" });

const BODY = "body.md";
const PROPS = "props.md";
const GONE = "gone.md";

const MINE = "The release ships on Friday.";
const INCOMING = "The release ships on Monday.";
const KEPT_EDIT = "Written here while the repository was deleting it.";
/** Typed over `KEPT_EDIT`, so a save that never happened cannot pass for one that did. */
const EDIT_AFTER_DELETION = `${KEPT_EDIT} Edited after the deletion.`;

const CONFLICT_STRIPE = "Conflict";
/** The deletion names what it does: there is no "incoming version" of an article that is gone. */
const LET_GO_BANNER = "This article will be deleted when the changes are published";

let catalogName: string;
let project: GitlabProject;

const path = (file: string) => `${catalogName}/${file}`;

const body = (text: string) => `---\ntitle: Body\n---\n\n${text}\n`;
const props = (description: string) =>
	`---\ndescription: ${description}\ntitle: Props\n---\n\nA body neither side touches.\n`;
const gone = (text: string) => `---\ntitle: Gone\n---\n\n${text}\n`;

/** What `git merge` leaves in a file, written by hand the way an editor outside Gramax would. */
const withMarkers = (mine: string, incoming: string) =>
	body(`<<<<<<< ours\n${mine}\n=======\n${incoming}\n>>>>>>> theirs`);

type Manifest = {
	files: Record<
		string,
		{
			deleteOnFinish?: boolean;
			incoming?: unknown;
			properties: { key: string; decided?: string }[];
			unresolvedCount: number;
		}
	>;
	operations: Record<string, { stashOids: string[] }>;
};

const readManifest = async (page: Page): Promise<Manifest> =>
	JSON.parse(await readWorkdirFile(page, path(".git/gramax/conflicts.json"))) as Manifest;

/** The state the app itself holds, which is what the publish panel and the conflict modal read. */
const liveRepoState = (page: Page) =>
	evaluateOnApp(
		page,
		async (name: string) => {
			const { wm } = await window.app!;
			const catalog = await wm.current().getContextlessCatalog(name);
			return (await catalog.repo.getState()).inner.value as string;
		},
		catalogName,
	);

const openCatalog = async (catalogPage: CatalogPage) => {
	const sync = catalogPage.git().syncTrigger;
	if (await sync.isVisible()) return;

	await catalogPage.goto(remoteCatalogUrl(catalogName));
	await expect(sync).toBeVisible({ timeout: GIT_UI });
};

/** The article it opens on carries a button, every other one a link. */
const openArticle = async (page: Page, title: string) => {
	const navigation = page.getByRole("navigation", { name: "Catalog navigation" });
	await navigation
		.getByRole("link", { name: title })
		.or(navigation.getByRole("button", { name: title }))
		.first()
		.click();
};

const stripe = (page: Page) => page.getByRole("button", { exact: true, name: CONFLICT_STRIPE });

/** The conflict is decided in the window the stripe opens — there is no second set of buttons. */
const decideInArticle = async (page: Page, version: ConflictVersion) => {
	const popover = conflictPanel(page);
	if (!(await popover.isVisible())) await stripe(page).first().click();
	await expect(popover).toBeVisible({ timeout: GIT_UI });
	await chooseConflictVersion(popover, version);
	await closeConflictPanel(page);
};

/** Pulls a conflicting change in and takes what can be taken into the articles. */
const syncIntoArticles = async (catalogPage: CatalogPage) => {
	await catalogPage.git().sync();
	await expect(catalogPage.git().syncConflictAlert).toBeVisible({ timeout: GIT_SYNC });
	await catalogPage.git().syncConflictAlert.getByRole("button", { name: "Resolve conflict" }).click();
	await expect(catalogPage.git().syncConflictAlert).toBeHidden({ timeout: GIT_UI });
};

const expectStatus = async (page: Page, file: string, status: string) =>
	await expect(async () => {
		expect(await readArticleStatus(page, catalogName, file)).toBe(status);
	}).toPass({ timeout: GIT_CALL });

/**
 * The mark is gone, whatever git is left holding.
 *
 * The save a decision triggers stages the path, and a decision that took the repository's side
 * leaves the file equal to `HEAD` -- so git may list it as changed, or not list it at all. Neither
 * is the reader's business; the mark going is.
 */
const expectUnmarked = async (page: Page, file: string) =>
	await expect(async () => {
		expect(await readArticleStatus(page, catalogName, file)).not.toBe("conflict");
	}).toPass({ timeout: GIT_CALL });

test.describe("an inline conflict from the sync that raises it to the publication that settles it", () => {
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
			expect(await readWorkdirFile(sharedPage, path(PROPS))).toContain("description: Base");
		}).toPass({ timeout: GIT_SYNC });
	});

	test("one conflict goes from the sync that raises it to the publication that settles it", async ({
		catalogPage,
		sharedPage,
	}) => {
		test.setTimeout(240_000); // 3 × 78.6 s, the medians of the ten tests merged here, rounded up to 30 s

		await test.step("one sync leaves a body and a property in dispute and the catalog out of its modal state", async () => {
			// Inside the catalog before the write: a successful sync ends in a page reload, and a write
			// evaluated into a page that is reloading reaches nothing.
			await openCatalog(catalogPage);

			await writeWorkdirFile(sharedPage, path(BODY), body(MINE));
			await writeWorkdirFile(sharedPage, path(PROPS), props("Mine"));
			await waitForIndexed(sharedPage, path(BODY));
			await waitForIndexed(sharedPage, path(PROPS));
			await commitToRemote(
				project.id,
				[
					{ action: "update", content: body(INCOMING), filePath: BODY },
					{ action: "update", content: props("Theirs"), filePath: PROPS },
				],
				"e2e: the repository changes the same body and the same property",
			);

			await syncIntoArticles(catalogPage);

			// Both are decided in the articles, so the merge editor never opens and the catalog is not modal.
			await expect(catalogPage.git().conflictResolver).toBeHidden();
			expect(await liveRepoState(sharedPage)).toBe("default");

			await expect(async () => {
				const manifest = await readManifest(sharedPage);
				expect(manifest.files[BODY]?.unresolvedCount).toBe(1);
				expect(manifest.files[PROPS]?.properties.map((entry) => entry.key)).toEqual(["description"]);
			}).toPass({ timeout: GIT_CALL });

			// The body keeps the marker that holds its decision; the property block parses either way.
			expect(await readWorkdirFile(sharedPage, path(BODY))).toContain("<<<<<<<");
			expect(await readWorkdirFile(sharedPage, path(PROPS))).not.toContain("<<<<<<<");
		});

		await test.step("a second conflicting sync adds its round without losing the first one's way back", async () => {
			await openCatalog(catalogPage);
			const before = await listRepoStashes(sharedPage, catalogName);

			await writeWorkdirFile(sharedPage, path(GONE), gone(KEPT_EDIT));
			await waitForIndexed(sharedPage, path(GONE));
			await commitToRemote(
				project.id,
				[{ action: "delete", filePath: GONE }],
				"e2e: the repository retires the article being edited here",
			);

			await syncIntoArticles(catalogPage);

			// Each round puts the working copy aside in a stash of its own, and the operation is the only
			// thing pointing at them. A round that overwrites the pointer instead of adding to it leaves the
			// earlier stash in `refs/stash` with nothing holding it: the next catalog open replays it as one
			// somebody forgot, and the reader lands back in a conflict they had already decided.
			await expect(async () => {
				const held = Object.values((await readManifest(sharedPage)).operations).flatMap(
					(operation) => operation.stashOids,
				);
				const stashes = await listRepoStashes(sharedPage, catalogName);
				expect(stashes.length).toBeGreaterThan(before.length);
				expect([...stashes].sort()).toEqual([...held].sort());
			}).toPass({ timeout: GIT_CALL });

			// A deletion leaves nothing in the file to see it by — git keeps the local version whole — so
			// the record is the whole of the disagreement.
			await expect(async () => {
				const record = (await readManifest(sharedPage)).files[GONE];
				expect(record?.unresolvedCount).toBe(1);
				// There is no incoming version of an article that is gone, so none is frozen.
				expect(record?.incoming).toBeNull();
			}).toPass({ timeout: GIT_CALL });
			expect(await readWorkdirFile(sharedPage, path(GONE))).toContain(KEPT_EDIT);
		});

		await test.step("opening the catalog again leaves every decision where the reader left it", async () => {
			// A reload, not `goto`: the catalog is already open, and `goto` to the address the page is on does
			// not reload — the repository is only opened anew when the app starts.
			await sharedPage.reload();
			await expect(catalogPage.git().syncTrigger).toBeVisible({ timeout: GIT_UI });

			// Three decisions are open and none of them was published, so the catalog holds them in the
			// articles — not in the modal state that puts the merge editor over the whole catalog.
			expect(await liveRepoState(sharedPage)).toBe("default");
			expect(Object.keys((await readManifest(sharedPage)).files).sort()).toEqual([BODY, GONE, PROPS].sort());
			await expectStatus(sharedPage, BODY, "conflict");
			await expectStatus(sharedPage, GONE, "conflict");
		});

		await test.step("the article the repository deleted opens and takes an edit", async () => {
			await openCatalog(catalogPage);
			await openArticle(sharedPage, "Gone");

			// "Keep it or let it go" lives in the record, and there is no node in the body to hold it. Read
			// as a document that lost its node, every save of this article fails while the decision is open
			// — including the save the editor makes on its own.
			const editor = new ArticleEditorPom(catalogPage);
			await editor.rewrite(EDIT_AFTER_DELETION);
			await editor.assertMarkdownContains(EDIT_AFTER_DELETION);

			await expect(async () => {
				expect(await readWorkdirFile(sharedPage, path(GONE))).toContain(EDIT_AFTER_DELETION);
			}).toPass({ timeout: GIT_CALL });
			expect((await readManifest(sharedPage)).files[GONE]?.unresolvedCount).toBe(1);
		});

		await test.step("letting the article go leaves it on screen and read-only", async () => {
			await openCatalog(catalogPage);
			await openArticle(sharedPage, "Gone");

			// Keeping my version is offered beside the deletion.
			const popover = conflictPanel(sharedPage);
			if (!(await popover.isVisible())) await stripe(sharedPage).first().click();
			await expect(popover).toBeVisible({ timeout: GIT_UI });
			await expect.soft(conflictVersion(popover, "mine")).toBeVisible();
			await decideInArticle(sharedPage, "incoming");

			await expect(sharedPage.getByText(LET_GO_BANNER)).toBeVisible({ timeout: GIT_CALL });
			// It leaves the catalog when the operation is published; until then it is there to be read and
			// the decision taken back, not to be written.
			//
			// Against the document the article held a moment ago, not against the absence of the typed
			// text: a locator that never matched is "hidden" at once, and would be just as hidden if the
			// decision had emptied the body instead of freezing it.
			const frozen = new ArticleEditorPom(catalogPage);
			const before = await frozen.markdown();
			await sharedPage.getByText(KEPT_EDIT).click();
			await sharedPage.keyboard.type("typed into an article on its way out");
			// The save is debounced: flushed, a keystroke that reached the document would be in the article now.
			await frozen.forceSave();
			expect(await frozen.markdown()).toBe(before);
			await expect(async () => {
				expect((await readManifest(sharedPage)).files[GONE]?.deleteOnFinish).toBe(true);
			}).toPass({ timeout: GIT_CALL });
			// What will go is still readable: it leaves the disk with the publication, not before.
			expect.soft(await fileExists(sharedPage, path(GONE))).toBe(true);
		});

		await test.step("the body decided in the article stops being marked", async () => {
			await openCatalog(catalogPage);
			await openArticle(sharedPage, "Body");

			await decideInArticle(sharedPage, "incoming");

			// Against the markers, not only against the text the decision chose: the incoming side is inside
			// the markers too, so a file that still holds them would pass a check for the text alone.
			await expect(async () => {
				const saved = await readWorkdirFile(sharedPage, path(BODY));
				expect(saved).toContain(INCOMING);
				expect(saved).not.toContain("<<<<<<<");
			}).toPass({ timeout: GIT_CALL });
			await expectUnmarked(sharedPage, BODY);

			// The record outlives the dispute it carried: the property beside it is still open, so the
			// operation holds, and the path stays unmerged in git until the operation is finished. The count
			// is written by the save the decision triggers, which is debounced like every other save.
			await expect(async () => {
				expect((await readManifest(sharedPage)).files[BODY]?.unresolvedCount).toBe(0);
			}).toPass({ timeout: GIT_CALL });
		});

		await test.step("the mark follows the file, so markers put back by another editor bring it back", async () => {
			await openCatalog(catalogPage);
			// Off the article first: the web build has no file watcher, so an editor still holding this
			// article would write its own copy back over the one put here.
			await openArticle(sharedPage, "Other");

			// Nothing about this goes through the app: this is the file as `git checkout --conflict` or an
			// undo in another editor leaves it. The record says the dispute was settled, the text says it is
			// not, and the text is what the reader is looking at.
			await writeWorkdirFile(sharedPage, path(BODY), withMarkers(MINE, INCOMING));
			expect(await readWorkdirFile(sharedPage, path(BODY))).toContain("<<<<<<<");
			await expectStatus(sharedPage, BODY, "conflict");

			// Taking the repository's version is what the decision was, so the article now matches the
			// repository: with the markers gone it is not conflicted, and it is not a change either.
			await writeWorkdirFile(sharedPage, path(BODY), body(INCOMING));
			expect(await readWorkdirFile(sharedPage, path(BODY))).not.toContain("<<<<<<<");
			await expect(async () => {
				expect(await readArticleStatus(sharedPage, catalogName, BODY)).toBeNull();
			}).toPass({ timeout: GIT_CALL });
		});

		await test.step("the property decided in the article stops being marked", async () => {
			await openCatalog(catalogPage);
			await openArticle(sharedPage, "Props");

			await takeSettingsVersion(sharedPage, "incoming");

			await expect(async () => {
				expect(await readWorkdirFile(sharedPage, path(PROPS))).toContain("description: Theirs");
			}).toPass({ timeout: GIT_CALL });
			await expectUnmarked(sharedPage, PROPS);

			// Nothing is left to decide, and the operation is still held: it keeps the frozen sides and the
			// stashes until the changes are published, which is what can take them back until then.
			const manifest = await readManifest(sharedPage);
			expect(manifest.files[PROPS]?.unresolvedCount).toBe(0);
			expect(manifest.files[PROPS]?.properties.filter((entry) => !entry.decided)).toEqual([]);
			expect(Object.keys(manifest.operations).length).toBeGreaterThan(0);
		});

		await test.step("the publish panel offers publication once nothing is left to decide", async () => {
			await openCatalog(catalogPage);
			const git = catalogPage.git();
			await git.openPublish();

			await expect(git.publishTab.getByText("Conflicts", { exact: true })).toBeHidden({ timeout: GIT_CALL });
			await expect(git.publishButton).toBeEnabled({ timeout: GIT_CALL });
			await git.closePublish();
		});

		await test.step("publishing settles the operation, the index and the stashes at once", async () => {
			await openCatalog(catalogPage);

			await catalogPage.git().publish("e2e: publish everything the conflict decided");

			// The commit is the point of all of it: git held these paths unmerged from the first round until
			// here, and a path left that way is a commit that cannot be made.
			await expect(async () => {
				expect(await readRemoteFile(project.id, BODY)).toContain(INCOMING);
				expect(await readRemoteFile(project.id, PROPS)).toContain("description: Theirs");
				expect(await remoteFileExists(project.id, GONE)).toBe(false);
			}).toPass({ timeout: GIT_PUBLISH });

			// Nothing is held any more: no record, no operation, and no stash left for a later catalog open
			// to replay as one somebody forgot.
			await expect(async () => {
				const manifest = await readManifest(sharedPage);
				expect(manifest.files).toEqual({});
				expect(manifest.operations).toEqual({});
				expect(await listRepoStashes(sharedPage, catalogName)).toEqual([]);
				expect(await fileExists(sharedPage, path(GONE))).toBe(false);
			}).toPass({ timeout: GIT_PUBLISH });

			expect(await liveRepoState(sharedPage)).toBe("default");
			expect(await readWorkdirFile(sharedPage, path(BODY))).toContain(INCOMING);
		});
	});
});
