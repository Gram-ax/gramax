import { expect, type Page } from "@playwright/test";
import { evaluateOnApp } from "@utils/app";
import { GIT_CALL, GIT_PUBLISH, GIT_SYNC, GIT_UI } from "@utils/budgets";
import { commitToRemote, type GitlabProject, nextTempRepoName, readRemoteFile } from "@utils/gitlab";
import { recentSpans } from "@utils/spans";
import { gitTest as test } from "@web/fixtures/git.fixture";
import type CatalogPage from "@web/pom/catalog.page";
import {
	chooseConflictVersion,
	closeConflictPanel,
	conflictPanel,
	conflictVersion,
	takeSettingsVersion,
} from "@web/pom/conflict-panel.pom";
import { ArticleEditorPom } from "@web/pom/editor.pom";
import { diffPanel } from "@web/utils/diffSeam";
import { hookCatalogPage } from "@web/utils/hookPages";
import { ARTICLE_TEXT, remoteCatalogUrl } from "../catalog-setup";
import {
	readArticleStatus,
	readRepoState,
	readWorkdirFile,
	resolveConflict,
	waitForIndexed,
	writeWorkdirFile,
} from "./stash-helpers";
import { prepareStashCatalog } from "./stash-setup";

/**
 * A conflicting sync that ends in the article rather than in the merge editor.
 *
 * The chain this covers is the one the design promises and nothing smaller proves: the pull leaves
 * markers, the article opens them as a node, editing and syncing stay available while they are
 * there, the frozen base of the first round survives the second, and publication unlocks only when
 * the last marker is gone. What the node looks like and how each resolution writes itself back is
 * `features/diff/inline-conflict-resolution.spec.ts`, which needs no repository for it.
 *
 * Repeat this file as a whole rather than with `--repeat-each`: the catalog and its repository are
 * module state the first case sets, and a second copy re-seeds them under the first.
 */

test.use({ isolated: false });
test.describe.configure({ mode: "serial" });

const ARTICLE = "test.md";
const OTHER = "other.md";
const IGNORE_FILE = ".gitignore";
const BLOCKS = "blocks.md";
const BROKEN = "broken.md";
const PROPS = "props.md";
const ADDED = "added.md";
const HEADING = "heading.md";
const TITLED = "titled.md";

/** An unclosed flow mapping: the delimiters are in place, the YAML between them cannot be read. */
const BROKEN_PROPS = "---\ntitle: [unclosed\nmore: {a\n---\n\n";

const HEAD_BLOCK = "A heading block neither side touches.";
const BASE_MIDDLE = "The release ships in autumn.";
const BASE_TAIL = "Tail paragraph.";
const INCOMING_TAIL = "Tail paragraph, from the repository.";

const MINE = "The release ships on Friday.";
const INCOMING = "The release ships on Monday.";
const POST_CONFLICT_EDIT = " Written while the conflict was open.";

const CONFLICT_STRIPE = "Conflict";

let catalogName: string;
let project: GitlabProject;

const path = (file = ARTICLE) => `${catalogName}/${file}`;
// Both sides write above the text the base already has, so that text stays outside the conflict.
const article = (body: string) => `---\ntitle: Test\n---\n\n${body}\n\n${ARTICLE_TEXT}\n`;

const liveRepoState = async (page: Page) =>
	evaluateOnApp(
		page,
		async (name: string) => {
			const { wm } = await window.app!;
			const catalog = await wm.current().getContextlessCatalog(name);
			return (await catalog.repo.getState()).inner.value as string;
		},
		catalogName,
	);

/** `.git/gramax/conflicts.json` — what the app froze, read from disk rather than through the app. */
const readManifest = async (page: Page) => {
	const raw = await readWorkdirFile(page, `${catalogName}/.git/gramax/conflicts.json`);
	return JSON.parse(raw) as {
		files: Record<
			string,
			{
				base: { oid: string; path: string } | null;
				properties: { key: string; decided?: string }[];
				unresolvedCount: number;
			}
		>;
	};
};

/**
 * Waits for the manifest to say something, and says why it never did.
 *
 * The record is written by the ingest, several steps after the markers reach the file, and it is
 * taken away again by the staging guard. A bare timeout here names neither, so the spans of the run
 * come with the failure.
 */
const expectManifest = async (page: Page, check: (manifest: Awaited<ReturnType<typeof readManifest>>) => void) => {
	try {
		await expect(async () => check(await readManifest(page))).toPass({ timeout: GIT_CALL });
	} catch (error) {
		const spans = await recentSpans(page, 160).catch((reason) => [{ unavailable: String(reason) }]);
		await test.info().attach("conflict-spans", {
			body: JSON.stringify(spans, null, 2),
			contentType: "application/json",
		});
		throw error;
	}
};

/** The frozen side itself, by the oid the manifest names it with. */
const readFrozenSide = (page: Page, oid: string) => readWorkdirFile(page, `${catalogName}/.git/gramax/blobs/${oid}`);

const openPublishPanel = async (catalogPage: CatalogPage) => {
	const git = catalogPage.git();
	if (await git.publishTab.isVisible()) return git;

	await expect(git.publishTrigger).toBeVisible({ timeout: GIT_CALL });
	await git.publishTrigger.click();
	await expect(git.publishTab).toBeVisible({ timeout: GIT_UI });
	return git;
};

const abortConflictAndWait = async (catalogPage: CatalogPage, page: Page) => {
	// The dialog hides on Cancel while the abort can still be replaying the stash.
	await page.waitForFunction(() => window.onbeforeunload !== null);
	await catalogPage.git().abortConflict();
	await page.waitForFunction(() => window.onbeforeunload === null);
};

const closePublishPanel = async (catalogPage: CatalogPage) => {
	const git = catalogPage.git();
	if (await git.publishTab.isVisible()) await git.publishTrigger.click();
	await expect(git.publishTab).toBeHidden();
};

/**
 * Opens the conflicted article and waits for its toolbar.
 *
 * A sync leaves the catalog on whichever article comes first, and the address of the conflicted one
 * is not enough on its own — the catalog answers it with its root until the navigation is built.
 */
const openCatalog = async (catalogPage: CatalogPage) => {
	const sync = catalogPage.git().syncTrigger;
	if (await sync.isVisible()) return;

	await catalogPage.goto(remoteCatalogUrl(catalogName));
	await catalogPage.waitForLoad();
	await expect(sync).toBeVisible({ timeout: GIT_UI });
};

/** The conflict is decided in the window the stripe opens — there is no second set of buttons. */
const takeIncomingInArticle = async (page: Page) => {
	const popover = conflictPanel(page);
	if (!(await popover.isVisible())) await stripe(page).first().click();
	await expect(popover).toBeVisible({ timeout: GIT_UI });
	await chooseConflictVersion(popover, "incoming");
	await closeConflictPanel(page);
};

const stripe = (page: Page) => page.getByRole("button", { exact: true, name: CONFLICT_STRIPE });

/** The article the catalog opens on carries a button in the navigation, every other one a link. */
const articleInNavigation = (page: Page, name: string) => {
	const navigation = page.getByRole("navigation", { name: "Catalog navigation" });
	return navigation.getByRole("link", { name }).or(navigation.getByRole("button", { name })).first();
};

const openConflictedArticle = async (catalogPage: CatalogPage, page: Page) => {
	if (await stripe(page).first().isVisible()) return;

	await openCatalog(catalogPage);

	const article = articleInNavigation(page, "Test");
	if (await article.isVisible()) await article.click();
	await expect(stripe(page).first()).toBeVisible({ timeout: GIT_UI });
};

/** Both sides edit the same line, so replaying the stash on top of the pull cannot merge it. */
const raiseConflict = async (catalogPage: CatalogPage, page: Page) => {
	await catalogPage.goto(remoteCatalogUrl(catalogName));
	await catalogPage.waitForLoad();

	await writeWorkdirFile(page, path(), article(MINE));
	// The stash is decided on the index, not on the working copy: a pull that starts before the write
	// lands there takes nothing aside and the local edit is simply overwritten.
	await waitForIndexed(page, path());
	await commitToRemote(
		project.id,
		[{ action: "update", content: article(INCOMING), filePath: ARTICLE }],
		"e2e: conflicting remote edit",
	);

	await catalogPage.git().sync();
	await expect(catalogPage.git().syncConflictAlert).toBeVisible({ timeout: GIT_SYNC });
};

test.describe("a conflicting sync is resolved in the article", () => {
	test.beforeAll(async ({ sharedPage, basePage, startUrl }, testInfo) => {
		const catalogPage = await hookCatalogPage({ sharedPage, basePage, startUrl }, testInfo);
		const tempRepoName = nextTempRepoName(testInfo.workerIndex);
		catalogName = tempRepoName;
		project = await prepareStashCatalog(catalogPage, sharedPage, { name: catalogName });

		await catalogPage.git().assertCurrentBranch("master");
	});

	// Five steps of one conflict in `test.md`: each picks it up where the one before left it.
	test("one conflict in an article is opened, edited around, blocked on and resolved in place", async ({
		catalogPage,
		sharedPage,
	}) => {
		await test.step("the conflict opens in the article and the merge editor stays shut", async () => {
			await raiseConflict(catalogPage, sharedPage);

			await catalogPage.git().syncConflictAlert.getByRole("button", { name: "Resolve conflict" }).click();
			await expect(catalogPage.git().syncConflictAlert).toBeHidden({ timeout: GIT_UI });
			await expect(catalogPage.git().conflictResolver).toBeHidden();

			// The conflict is marked where the reader looks for it, and the article behind the mark is
			// the one that holds it — the sync leaves the catalog on whichever article comes first.
			await expect(
				articleInNavigation(sharedPage, "Test").getByRole("img", { name: "Article has unresolved conflicts" }),
			).toBeVisible({
				timeout: GIT_UI,
			});
			await articleInNavigation(sharedPage, "Test").click();

			await expect(stripe(sharedPage).first()).toBeVisible({ timeout: GIT_UI });

			await stripe(sharedPage).first().click();
			await expect(conflictVersion(conflictPanel(sharedPage), "mine")).toBeVisible();
			// The window shows both versions, so it has to be gone before the article is read for one.
			await stripe(sharedPage).first().click();
			await expect(conflictPanel(sharedPage)).toBeHidden({ timeout: GIT_UI });

			// The repository version is offered, not shown: the article keeps mine and the stripe holds
			// theirs, so the text carries no marks of an edit nobody has accepted.
			await expect(sharedPage.getByText(MINE, { exact: true })).toBeVisible();
			await expect(sharedPage.getByText(INCOMING, { exact: true })).toBeHidden();
			// What the stripe shows when it is opened is `features/diff/inline-conflict-resolution.spec.ts`,
			// which needs no repository for it.
			// Exactly: the publish trigger says "Catalog has unresolved conflicts" while one is open, and a
			// role name is matched as a substring.
			await expect(sharedPage.getByRole("button", { exact: true, name: "Conflict" })).toBeVisible();

			// The markers are the record of the conflict; the repository is out of its modal state, which
			// is what leaves editing and syncing available.
			expect(await readWorkdirFile(sharedPage, path())).toContain("<<<<<<<");
			expect((await readRepoState(sharedPage, catalogName)).value).toBe("default");

			const manifest = await readManifest(sharedPage);
			expect(manifest.files[ARTICLE]?.base?.oid).toBeTruthy();
			expect(manifest.files[ARTICLE]?.unresolvedCount).toBe(1);
		});

		await test.step("the article stays editable beside the unresolved conflict", async () => {
			await openConflictedArticle(catalogPage, sharedPage);
			const editor = new ArticleEditorPom(catalogPage);

			// Typing into the conflict itself answers it; the block beside it is the reader's to edit.
			await editor.proseMirror.getByText(ARTICLE_TEXT, { exact: true }).click();
			await sharedPage.keyboard.press("End");
			await editor.type(POST_CONFLICT_EDIT);
			await editor.forceSave();

			await expect(async () => {
				const saved = await readWorkdirFile(sharedPage, path());
				expect(saved).toContain(POST_CONFLICT_EDIT);
				expect(saved).toContain("<<<<<<<");
			}).toPass({ timeout: GIT_CALL });
		});

		await test.step("publication is blocked while a marker remains, synchronization is not", async () => {
			await openConflictedArticle(catalogPage, sharedPage);
			const git = await openPublishPanel(catalogPage);

			await expect(git.publishTab.getByText("Conflicts", { exact: true })).toBeVisible({ timeout: GIT_CALL });
			await expect(git.publishButton).toBeDisabled();
			await expect(git.syncTrigger).toBeEnabled();

			await closePublishPanel(catalogPage);
		});

		// A sync's conflict holds only its own article: the rest is published, and the conflict stays
		// open with its markers out of the commit.
		await test.step("an article without a conflict is published past the open one", async () => {
			await writeWorkdirFile(sharedPage, path(OTHER), "---\ntitle: Other\n---\n\nPublished past the conflict.\n");
			await waitForIndexed(sharedPage, path(OTHER));
			await openConflictedArticle(catalogPage, sharedPage);
			const git = await openPublishPanel(catalogPage);

			await expect(git.publishTab.getByRole("checkbox", { name: "Test" })).not.toBeChecked({ timeout: GIT_CALL });
			await expect(git.publishButton).toBeEnabled({ timeout: GIT_CALL });
			await git.publishButton.click();
			await expect(git.publishTab).toBeHidden({ timeout: GIT_PUBLISH });

			expect(await readRemoteFile(project.id, OTHER)).toContain("Published past the conflict.");
			expect(await readRemoteFile(project.id, ARTICLE)).not.toContain("<<<<<<<");
			expect(await readWorkdirFile(sharedPage, path())).toContain("<<<<<<<");
			await expectManifest(sharedPage, (manifest) => expect(manifest.files[ARTICLE]?.unresolvedCount).toBe(1));
		});

		await test.step("a second sync leaves the first conflict and its frozen base untouched", async () => {
			await openConflictedArticle(catalogPage, sharedPage);

			const before = await readManifest(sharedPage);
			const baseOid = before.files[ARTICLE]!.base!.oid;
			const baseBytes = await readFrozenSide(sharedPage, baseOid);

			await commitToRemote(
				project.id,
				[
					{
						action: "update",
						// Its own title: the navigation is read by title, and a second "Test" would make the
						// conflicted article ambiguous.
						content: "---\ntitle: Other\n---\n\nA second round, on the other article.\n",
						filePath: OTHER,
					},
				],
				"e2e: incoming work while the conflict is open",
			);
			await catalogPage.git().sync();

			const after = await readManifest(sharedPage);
			expect(after.files[ARTICLE]!.base!.oid).toBe(baseOid);
			expect(await readFrozenSide(sharedPage, baseOid)).toBe(baseBytes);

			const saved = await readWorkdirFile(sharedPage, path());
			expect(saved).toContain("<<<<<<<");
			expect(saved).toContain(POST_CONFLICT_EDIT);
		});

		await test.step("resolving the last conflict unlocks publication", async () => {
			await openConflictedArticle(catalogPage, sharedPage);

			await takeIncomingInArticle(sharedPage);
			const editor = new ArticleEditorPom(catalogPage);
			await editor.assertMarkdownContains(INCOMING);
			expect(await readWorkdirFile(sharedPage, path())).not.toContain("<<<<<<<");

			// The article stops reading as conflicted the moment its text is settled; git keeps the path
			// unmerged until publication, and the reader is not told about that.
			await expect
				.poll(() => readArticleStatus(sharedPage, catalogName, ARTICLE), { timeout: GIT_CALL })
				.not.toBe("conflict");

			const git = await openPublishPanel(catalogPage);
			await expect(git.publishTab.getByText("Conflicts", { exact: true })).toBeHidden({ timeout: GIT_CALL });
			await expect(git.publishButton).toBeEnabled({ timeout: GIT_CALL });

			await git.publish("e2e: resolved inline conflict");
		});
	});

	test("an incoming edit the reader did not touch arrives without a question", async ({
		catalogPage,
		sharedPage,
	}) => {
		await openCatalog(catalogPage);

		const blocks = (middle: string, tail: string) =>
			`---\ntitle: Blocks\n---\n\n${HEAD_BLOCK}\n\n${middle}\n\n${tail}\n`;
		// The base comes down from the repository rather than being published from here: the publish
		// button carries a different name while the catalog holds a conflict.
		await commitToRemote(
			project.id,
			[{ action: "create", content: blocks(BASE_MIDDLE, BASE_TAIL), filePath: BLOCKS }],
			"e2e: a base with three blocks",
		);
		await catalogPage.git().sync();
		await expect(async () => {
			expect(await readWorkdirFile(sharedPage, path(BLOCKS))).toContain(BASE_MIDDLE);
		}).toPass({ timeout: GIT_SYNC });

		await writeWorkdirFile(sharedPage, path(BLOCKS), blocks(MINE, BASE_TAIL));
		await waitForIndexed(sharedPage, path(BLOCKS));
		await commitToRemote(
			project.id,
			[{ action: "update", content: blocks(INCOMING, INCOMING_TAIL), filePath: BLOCKS }],
			"e2e: conflicting middle and an untouched tail",
		);

		await catalogPage.git().sync();

		await expect(async () => {
			const saved = await readWorkdirFile(sharedPage, path(BLOCKS));
			// One marker block, around the paragraph both sides rewrote.
			expect(saved.match(/<<<<<<</g) ?? []).toHaveLength(1);
			// The tail only the repository touched is simply there.
			expect(saved).toContain(INCOMING_TAIL);
			expect(saved).toContain(HEAD_BLOCK);
		}).toPass({ timeout: GIT_SYNC });

		await expectManifest(sharedPage, (manifest) => expect(manifest.files[BLOCKS]?.unresolvedCount).toBe(1));

		// Resolved outside the editor, the way `git checkout --theirs` resolves one: the markers go and
		// nothing is left to argue about. The record stays, holding nothing — the frozen sides are what
		// brings the conflict back if the file does, and publish stages the paths it names.
		await writeWorkdirFile(sharedPage, path(BLOCKS), blocks(INCOMING, INCOMING_TAIL));
		await waitForIndexed(sharedPage, path(BLOCKS));
		await expectManifest(sharedPage, (manifest) => expect(manifest.files[BLOCKS]?.unresolvedCount).toBe(0));
	});

	/**
	 * A conflict that never touches the body. Git writes its markers inside the property block, which
	 * makes the file unreadable to everything that reads properties; the merge takes the block apart
	 * by key instead, writes back one that parses, and keeps the disagreement in the manifest.
	 */
	test("two articles added at one path are decided in it, both kept if asked", async ({
		catalogPage,
		sharedPage,
	}) => {
		await openCatalog(catalogPage);
		const added = (body: string) => `---\ntitle: Added\n---\n\n${body}\n`;

		await writeWorkdirFile(sharedPage, path(ADDED), added("Written here first."));
		await waitForIndexed(sharedPage, path(ADDED));
		await commitToRemote(
			project.id,
			[{ action: "create", content: added("Written there first."), filePath: ADDED }],
			"e2e: the repository adds an article at the same path",
		);
		await catalogPage.git().sync();
		await expect(catalogPage.git().syncConflictAlert).toBeVisible({ timeout: GIT_SYNC });
		await catalogPage.git().syncConflictAlert.getByRole("button", { name: "Resolve conflict" }).click();
		await expect(catalogPage.git().syncConflictAlert).toBeHidden({ timeout: GIT_UI });
		await expect(catalogPage.git().conflictResolver).toBeHidden();

		await catalogPage.goto(remoteCatalogUrl(catalogName, "added"));
		await catalogPage.waitForLoad();
		await stripe(sharedPage).first().click();
		const popover = conflictPanel(sharedPage);
		await expect(popover.getByRole("heading", { name: "Conflict: you both added a new block" })).toBeVisible({
			timeout: GIT_UI,
		});
		await chooseConflictVersion(popover, "both");
		await closeConflictPanel(sharedPage);

		await expect(async () => {
			const saved = await readWorkdirFile(sharedPage, path(ADDED));
			expect(saved).toContain("Written here first.");
			expect(saved).toContain("Written there first.");
			expect(saved).not.toContain("<<<<<<<");
		}).toPass({ timeout: GIT_CALL });
	});

	test("properties both sides changed are decided in the article", async ({ catalogPage, sharedPage }) => {
		await openCatalog(catalogPage);

		const props = (description: string, tags: string) =>
			`---\ndescription: ${description}\ntags: ${tags}\ntitle: Props\n---\n\nA body neither side touches.\n`;
		await commitToRemote(
			project.id,
			[{ action: "create", content: props("Base", "[base]"), filePath: PROPS }],
			"e2e: an article whose properties are about to disagree",
		);
		await catalogPage.git().sync();
		await expect(async () => {
			expect(await readWorkdirFile(sharedPage, path(PROPS))).toContain("description: Base");
		}).toPass({ timeout: GIT_SYNC });

		await writeWorkdirFile(sharedPage, path(PROPS), props("Mine", "[base]"));
		await waitForIndexed(sharedPage, path(PROPS));
		await commitToRemote(
			project.id,
			[{ action: "update", content: props("Theirs", "[base, theirs]"), filePath: PROPS }],
			"e2e: the repository changes the same property, and a list beside it",
		);

		await catalogPage.git().sync();

		// A property conflict announces itself like any other, and the same button leads into the
		// article rather than into the merge editor.
		await expect(catalogPage.git().syncConflictAlert).toBeVisible({ timeout: GIT_SYNC });
		await catalogPage.git().syncConflictAlert.getByRole("button", { name: "Resolve conflict" }).click();
		await expect(catalogPage.git().syncConflictAlert).toBeHidden({ timeout: GIT_UI });
		await expect(catalogPage.git().conflictResolver).toBeHidden();

		await expectManifest(sharedPage, (manifest) => {
			expect(manifest.files[PROPS]?.unresolvedCount).toBe(1);
		});

		// The block on disk parses and holds my value; the tag only the repository added is simply
		// there, because a list is a set to its author.
		await expect(async () => {
			const saved = await readWorkdirFile(sharedPage, path(PROPS));
			expect(saved).not.toContain("<<<<<<<");
			expect(saved).toContain("description: Mine");
			expect(saved).toContain("theirs");
		}).toPass({ timeout: GIT_SYNC });

		// Taken into the article, so the repository is out of its modal state and the merge editor
		// never opens.
		expect((await readRepoState(sharedPage, catalogName)).value).toBe("default");

		const git = await openPublishPanel(catalogPage);
		await expect(git.publishTab.getByText("Conflicts", { exact: true })).toBeVisible({ timeout: GIT_CALL });
		await expect(git.publishTab.getByRole("checkbox", { name: "Props" })).not.toBeChecked();
		await closePublishPanel(catalogPage);

		// Decided where the reader meets it: the stripe on the properties column. A sync leaves the
		// catalog on whichever article it was reading, so the conflicted one is opened from the
		// navigation, where its mark is.
		await articleInNavigation(sharedPage, "Props").click();
		// The article's own fields have no place in its text: the toolbar's arrows still count them and
		// open their panel.
		await diffPanel(sharedPage).getByRole("button", { name: "Next change" }).click();
		await expect(
			conflictPanel(sharedPage).getByRole("heading", { name: "Conflict: you both changed the article settings" }),
		).toBeVisible({ timeout: GIT_UI });
		await closeConflictPanel(sharedPage);
		await takeSettingsVersion(sharedPage, "incoming");

		await expect(async () => {
			expect(await readWorkdirFile(sharedPage, path(PROPS))).toContain("description: Theirs");
		}).toPass({ timeout: GIT_CALL });
		// The record outlives the dispute it carried: publish stages the paths it names, and git holds
		// this one unmerged until then.
		await expectManifest(sharedPage, (manifest) => {
			expect(manifest.files[PROPS]?.unresolvedCount).toBe(0);
			expect(manifest.files[PROPS]?.properties.filter((entry) => !entry.decided)).toEqual([]);
		});

		// The decision reaches the publish panel too, not only the article and the navigation.
		const decided = await openPublishPanel(catalogPage);
		await expect(decided.publishTab.getByText("Conflicts", { exact: true })).toBeHidden({ timeout: GIT_CALL });
		await expect(decided.publishButton).toBeEnabled();
		await closePublishPanel(catalogPage);
	});

	/**
	 * The title is a property like any other, and the one the reader sees without opening anything:
	 * it is the article's first line. Deciding it has to reach that line while the article is open —
	 * the decision is made in the editor, so finding it there only after a reload is no decision.
	 */
	test("a decided title reaches the open article and the publish panel", async ({ catalogPage, sharedPage }) => {
		// A catalog materialized again — which `versionControl/statuses` does on its own — must not come
		// back in a conflict state: the conflict was taken into the article several steps ago.
		expect(await liveRepoState(sharedPage)).toBe("default");
		await openCatalog(catalogPage);

		const heading = (title: string) => `---\ntitle: ${title}\n---\n\nA body neither side touches.\n`;
		await commitToRemote(
			project.id,
			[{ action: "create", content: heading("Heading Base"), filePath: HEADING }],
			"e2e: an article whose title is about to disagree",
		);
		await catalogPage.git().sync();
		await expect(async () => {
			expect(await readWorkdirFile(sharedPage, path(HEADING))).toContain("title: Heading Base");
		}).toPass({ timeout: GIT_SYNC });

		await writeWorkdirFile(sharedPage, path(HEADING), heading("Heading Mine"));
		await waitForIndexed(sharedPage, path(HEADING));
		await commitToRemote(
			project.id,
			[{ action: "update", content: heading("Heading Theirs"), filePath: HEADING }],
			"e2e: the repository renames the same article",
		);

		await catalogPage.git().sync();
		await expect(catalogPage.git().syncConflictAlert).toBeVisible({ timeout: GIT_SYNC });
		await catalogPage.git().syncConflictAlert.getByRole("button", { name: "Resolve conflict" }).click();
		await expect(catalogPage.git().syncConflictAlert).toBeHidden({ timeout: GIT_UI });

		// The article it opens on carries a button, every other one a link; a sync leaves the catalog on
		// whichever it was reading.
		const navigation = sharedPage.getByRole("navigation", { name: "Catalog navigation" });
		await navigation
			.getByRole("link", { name: "Heading Mine" })
			.or(navigation.getByRole("button", { name: "Heading Mine" }))
			.first()
			.click();

		const editor = new ArticleEditorPom(catalogPage);
		await expect(editor.body.getByText("Heading Mine", { exact: true })).toBeVisible({ timeout: GIT_UI });

		await takeIncomingInArticle(sharedPage);

		// No reload in between: the article on screen is the one that was decided.
		await expect(editor.body.getByText("Heading Theirs", { exact: true })).toBeVisible({ timeout: GIT_CALL });
		await expectManifest(sharedPage, (manifest) => {
			expect(manifest.files[HEADING]?.unresolvedCount).toBe(0);
			expect(manifest.files[HEADING]?.properties.filter((entry) => !entry.decided)).toEqual([]);
		});

		// The stripe stays where the dispute was, so the decision can be taken back from it.
		await sharedPage.getByRole("button", { exact: true, name: "Conflict resolved" }).first().click();
		// The server writes the title and reloads the article; the panel stays open through each answer.
		for (const version of ["mine", "incoming", "mine"] as const) {
			await conflictVersion(conflictPanel(sharedPage), version).click();
			await expect(conflictVersion(conflictPanel(sharedPage), version)).toHaveAttribute("aria-checked", "true", {
				timeout: GIT_CALL,
			});
			// As wide as the article each time, the reopened panel included.
			const [panel, body] = [await conflictPanel(sharedPage).boundingBox(), await editor.body.boundingBox()];
			expect(panel!.width).toBeGreaterThan(body!.width * 0.8);
		}
		await closeConflictPanel(sharedPage);
		await expect(editor.body.getByText("Heading Mine", { exact: true })).toBeVisible({ timeout: GIT_CALL });

		const git = await openPublishPanel(catalogPage);
		await expect(git.publishTab.getByText("Conflicts", { exact: true })).toBeHidden({ timeout: GIT_CALL });
		await expect(git.publishButton).toBeEnabled();
		await closePublishPanel(catalogPage);
	});

	/**
	 * The other half of the fallback. This file is an article — `.md`, in the catalog, opened by the
	 * navigation — and its frontmatter cannot be read, which `parseMarkdown` answers with empty props
	 * and empty content. There is no document to put a conflict node into, so the whole file goes to
	 * the merge editor with its broken block and its markers together.
	 */
	// With another field in dispute the title is answered in the settings panel, and the open
	// article has to follow that answer just as it follows the title stripe.
	test("a title decided among the article settings reaches the open article", async ({ catalogPage, sharedPage }) => {
		await openCatalog(catalogPage);

		const titled = (title: string, description: string) =>
			`---\ntitle: ${title}\ndescription: ${description}\n---\n\nA body neither side touches.\n`;
		await commitToRemote(
			project.id,
			[{ action: "create", content: titled("Titled Base", "Base"), filePath: TITLED }],
			"e2e: an article whose title and description are about to disagree",
		);
		await catalogPage.git().sync();
		await expect(async () => {
			expect(await readWorkdirFile(sharedPage, path(TITLED))).toContain("title: Titled Base");
		}).toPass({ timeout: GIT_SYNC });

		await writeWorkdirFile(sharedPage, path(TITLED), titled("Titled Mine", "Mine"));
		await waitForIndexed(sharedPage, path(TITLED));
		await commitToRemote(
			project.id,
			[{ action: "update", content: titled("Titled Theirs", "Theirs"), filePath: TITLED }],
			"e2e: the repository renames it and describes it otherwise",
		);

		await catalogPage.git().sync();
		await expect(catalogPage.git().syncConflictAlert).toBeVisible({ timeout: GIT_SYNC });
		await catalogPage.git().syncConflictAlert.getByRole("button", { name: "Resolve conflict" }).click();
		await expect(catalogPage.git().syncConflictAlert).toBeHidden({ timeout: GIT_UI });

		await closePublishPanel(catalogPage);
		await articleInNavigation(sharedPage, "Titled Mine").click();
		const editor = new ArticleEditorPom(catalogPage);
		await expect(editor.body.getByText("Titled Mine", { exact: true })).toBeVisible({ timeout: GIT_UI });

		await takeSettingsVersion(sharedPage, "incoming");

		// No reload in between: the article on screen is the one that was decided.
		await expect(editor.body.getByText("Titled Theirs", { exact: true })).toBeVisible({ timeout: GIT_CALL });
		await expect(async () => {
			expect(await readWorkdirFile(sharedPage, path(TITLED))).toContain("description: Theirs");
		}).toPass({ timeout: GIT_CALL });
	});

	test("an article whose properties cannot be read keeps the merge editor", async ({ catalogPage, sharedPage }) => {
		await openCatalog(catalogPage);

		const broken = (body: string) => `${BROKEN_PROPS}${body}\n`;
		await commitToRemote(
			project.id,
			[{ action: "create", content: broken("A body both sides rewrite."), filePath: BROKEN }],
			"e2e: an article whose properties do not parse",
		);
		await catalogPage.git().sync();
		await expect(async () => {
			expect(await readWorkdirFile(sharedPage, path(BROKEN))).toContain("both sides rewrite");
		}).toPass({ timeout: GIT_SYNC });

		await writeWorkdirFile(sharedPage, path(BROKEN), broken("My body."));
		await waitForIndexed(sharedPage, path(BROKEN));
		await commitToRemote(
			project.id,
			[{ action: "update", content: broken("Their body."), filePath: BROKEN }],
			"e2e: a conflict under properties that do not parse",
		);

		await catalogPage.git().sync();
		await expect(catalogPage.git().syncConflictAlert).toBeVisible({ timeout: GIT_SYNC });

		const state = await readRepoState(sharedPage, catalogName);
		expect(state.value).toBe("stashConflict");
		expect(state.conflictPaths).toContainEqual(expect.stringContaining(BROKEN));
		// Nothing for the article to decide: whatever the ingest froze before it gave up holds no
		// dispute, and the file is the merge editor's.
		expect((await readManifest(sharedPage)).files[BROKEN]?.unresolvedCount ?? 0).toBe(0);

		await abortConflictAndWait(catalogPage, sharedPage);
		await resolveConflict(sharedPage, catalogName, [
			{ content: broken("Their body."), path: state.conflictPaths![0]! },
		]);
	});
	/**
	 * Both kinds of conflict in one sync. The article is ingested and leaves the repository's modal
	 * state behind; the file that is not an article keeps it, which is what keeps the merge editor
	 * as its way out.
	 */
	test("an article and a file beside it take different ways out of one sync", async ({ catalogPage, sharedPage }) => {
		await openCatalog(catalogPage);

		await writeWorkdirFile(sharedPage, path(), article("My version of the article."));
		await writeWorkdirFile(sharedPage, path(IGNORE_FILE), "*.tmp\n*.mine\n");
		await waitForIndexed(sharedPage, path(), path(IGNORE_FILE));
		await commitToRemote(
			project.id,
			[
				{ action: "update", content: article("Their version of the article."), filePath: ARTICLE },
				{ action: "update", content: "*.tmp\n*.theirs\n", filePath: IGNORE_FILE },
			],
			"e2e: one sync, two kinds of conflict",
		);

		await catalogPage.git().sync();
		await expect(catalogPage.git().syncConflictAlert).toBeVisible({ timeout: GIT_SYNC });

		// The article is taken into the document; the file beside it keeps the repository's modal
		// state, which is what keeps the merge editor as its way out.
		const manifest = await readManifest(sharedPage);
		expect(manifest.files[ARTICLE]?.unresolvedCount).toBe(1);
		expect(manifest.files[IGNORE_FILE]).toBeUndefined();

		const state = await readRepoState(sharedPage, catalogName);
		expect(state.value).toBe("stashConflict");
		expect(state.conflictPaths).toContainEqual(expect.stringContaining(IGNORE_FILE));
		expect(state.conflictPaths).not.toContainEqual(expect.stringContaining(ARTICLE));

		await abortConflictAndWait(catalogPage, sharedPage);
		await resolveConflict(sharedPage, catalogName, [{ content: "*.tmp\n", path: state.conflictPaths![0]! }]);
	});

	/**
	 * The way out the test above only names: the file is opened from the publish panel into its own
	 * side-by-side view and decided there. Asserting the repository state alone would stay green if the
	 * view stopped opening, stopped loading the two versions, or stopped writing the choice.
	 */
	test("a file that is not an article is decided in the view the panel opens", async ({
		catalogPage,
		sharedPage,
	}) => {
		await openCatalog(catalogPage);

		await writeWorkdirFile(sharedPage, path(IGNORE_FILE), "*.tmp\n*.mine-only\n");
		await waitForIndexed(sharedPage, path(IGNORE_FILE));
		await commitToRemote(
			project.id,
			[{ action: "update", content: "*.tmp\n*.theirs-only\n", filePath: IGNORE_FILE }],
			"e2e: a conflict to decide in the file view",
		);

		await catalogPage.git().sync();
		const git = catalogPage.git();
		await expect(git.syncConflictAlert).toBeVisible({ timeout: GIT_SYNC });

		// Never ingested: it stays a repository conflict, which is what keeps the merge editor as its
		// way out.
		const state = await readRepoState(sharedPage, catalogName);
		expect.soft(state.value).toBe("stashConflict");
		expect.soft(state.conflictPaths).toContainEqual(expect.stringContaining(IGNORE_FILE));
		expect.soft((await readManifest(sharedPage)).files[IGNORE_FILE]).toBeUndefined();

		await git.openSyncConflictResolver();

		await git.publishTab.getByText(IGNORE_FILE, { exact: true }).click();
		await expect(sharedPage.getByRole("heading", { name: IGNORE_FILE })).toBeVisible({ timeout: GIT_UI });
		// Both versions are in the view, not just its frame.
		await expect(sharedPage.getByText("*.mine-only")).toBeVisible({ timeout: GIT_UI });
		await expect(sharedPage.getByText("*.theirs-only")).toBeVisible({ timeout: GIT_UI });

		await sharedPage.getByRole("button", { name: "Take the repository version" }).click();

		// The file leaves the conflict, and the rest of the catalog is not asked to: this sync also
		// re-raised the articles the cases above left differing from the repository, and `broken.md`
		// keeps the merge editor by design -- so the repository state stays conflicted on purpose.
		await expect(async () => {
			expect(await readWorkdirFile(sharedPage, path(IGNORE_FILE))).toBe("*.tmp\n*.theirs-only\n");
			expect((await readRepoState(sharedPage, catalogName)).conflictPaths).not.toContainEqual(
				expect.stringContaining(IGNORE_FILE),
			);
		}).toPass({ timeout: GIT_CALL });
	});
});
