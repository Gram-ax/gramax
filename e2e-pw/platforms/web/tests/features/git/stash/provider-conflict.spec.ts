import { expect, type Page } from "@playwright/test";
import { GIT_SYNC, GIT_UI } from "@utils/budgets";
import { commitToRemote, type GitlabProject, nextTempRepoName } from "@utils/gitlab";
import { gitTest as test } from "@web/fixtures/git.fixture";
import type CatalogPage from "@web/pom/catalog.page";
import { chooseConflictVersion } from "@web/pom/conflict-panel.pom";
import { hookCatalogPage } from "@web/utils/hookPages";
import { remoteCatalogUrl } from "../catalog-setup";
import { readWorkdirFile, writeWorkdirFile } from "./stash-helpers";
import { prepareStashCatalog } from "./stash-setup";

/**
 * A conflict in an article no navigation link points at: a provider keeps its own in `.gramax`.
 *
 * Everything the reader meets is here, because nothing smaller holds the chain together: the
 * publish panel names the fragment instead of its path, groups it under the provider, opens it
 * where it is answered, and the template picker refuses a template with the same dispute open.
 */

test.use({ isolated: false });
test.describe.configure({ mode: "serial" });

const FRAGMENT = ".gramax/fragments/note.md";
const FRAGMENT_TITLE = "Note";
const TEMPLATE = ".gramax/templates/report.md";
const TEMPLATE_TITLE = "Report";
const NOTE = ".gramax/inbox/release-check.md";
const NOTE_TITLE = "Release check";

const BASE = "The release ships in autumn.";
const MINE = "The release ships on Friday.";
const INCOMING = "The release ships on Monday.";

const CONFLICT_STRIPE = "Conflict";
const RESOLVED_STRIPE = "Conflict resolved";
const FRAGMENTS_GROUP = "Fragments";

let catalogName: string;
let project: GitlabProject;

const path = (file: string) => `${catalogName}/${file}`;
const provided = (title: string, body: string) => `---\ntitle: ${title}\n---\n\n${body}\n`;

/** The panel lists the notes of whoever is reading it, so the one in conflict has to be theirs. */
const noteFile = (body: string) =>
	`---\ntitle: ${NOTE_TITLE}\nauthor: e2e <e2e@gram.ax>\ndate: 2026-10-01T09:00:00.000Z\n---\n\n${body}\n`;

const openCatalog = async (catalogPage: CatalogPage) => {
	await catalogPage.goto(remoteCatalogUrl(catalogName));
	await catalogPage.waitForLoad();
};

const seedProviderArticles = async (catalogPage: CatalogPage) => {
	await commitToRemote(
		project.id,
		[
			{ action: "create", content: provided(FRAGMENT_TITLE, BASE), filePath: FRAGMENT },
			{ action: "create", content: provided(TEMPLATE_TITLE, BASE), filePath: TEMPLATE },
			{ action: "create", content: noteFile(BASE), filePath: NOTE },
		],
		"e2e: seed the articles a provider owns",
	);
	await openCatalog(catalogPage);
	await catalogPage.git().sync();
};

const raiseConflict = async (catalogPage: CatalogPage, page: Page, file: string, title: string) => {
	const write = (body: string) => (file === NOTE ? noteFile(body) : provided(title, body));
	await openCatalog(catalogPage);
	await writeWorkdirFile(page, path(file), write(MINE));
	await expect.poll(async () => await readWorkdirFile(page, path(file)), { timeout: GIT_UI }).toContain(MINE);
	await commitToRemote(
		project.id,
		[{ action: "update", content: write(INCOMING), filePath: file }],
		"e2e: conflicting remote edit of a provider article",
	);

	await catalogPage.git().sync();
	await expect(catalogPage.git().syncConflictAlert).toBeVisible({ timeout: GIT_SYNC });
	await catalogPage.git().syncConflictAlert.getByRole("button", { name: "Resolve conflict" }).click();
	await expect(catalogPage.git().syncConflictAlert).toBeHidden({ timeout: GIT_UI });
};

test.describe("a conflict in an article a provider owns", () => {
	test.beforeAll(async ({ sharedPage, basePage, startUrl }, testInfo) => {
		const catalogPage = await hookCatalogPage({ sharedPage, basePage, startUrl }, testInfo);
		catalogName = nextTempRepoName(testInfo.workerIndex);
		project = await prepareStashCatalog(catalogPage, sharedPage, { name: catalogName });

		await catalogPage.git().assertCurrentBranch("master");
		await seedProviderArticles(catalogPage);
	});

	test("the publish panel names the fragment and groups it under its provider", async ({
		catalogPage,
		sharedPage,
	}) => {
		await raiseConflict(catalogPage, sharedPage, FRAGMENT, FRAGMENT_TITLE);

		const publishTab = catalogPage.git().publishTab;
		await catalogPage.git().openPublish();

		await expect(publishTab.getByText(FRAGMENTS_GROUP, { exact: true })).toBeVisible({ timeout: GIT_UI });
		await expect(publishTab.getByText(FRAGMENT_TITLE, { exact: true })).toBeVisible();
		await expect(publishTab.getByText(FRAGMENT, { exact: true })).toBeHidden();
	});

	test("its row opens the fragment where the conflict is answered", async ({ catalogPage, sharedPage }) => {
		await openCatalog(catalogPage);
		await catalogPage.git().openPublish();
		await catalogPage.git().publishTab.getByText(FRAGMENT_TITLE, { exact: true }).click();

		// Scoped to the fragment itself: a stripe anywhere on the page would also match the article
		// behind the view, which is how the first version of this passed while the fragment showed none.
		const fragment = sharedPage.getByRole("region", { name: FRAGMENT_TITLE });
		const stripe = fragment.getByRole("button", { exact: true, name: CONFLICT_STRIPE }).first();
		await expect(stripe).toBeVisible({ timeout: GIT_UI });

		// The window answers a conflict in the fragment, so it is as wide as the fragment, the way it
		// is as wide as the article when it answers one there.
		await stripe.click();
		const popover = sharedPage.getByRole("dialog", { name: CONFLICT_STRIPE });
		await expect(popover).toBeVisible({ timeout: GIT_UI });
		const [popoverBox, fragmentBox] = [await popover.boundingBox(), await fragment.boundingBox()];
		expect(popoverBox.width).toBeGreaterThan(fragmentBox.width * 0.8);

		// Answering it there is the point: the decision goes back into the file the provider owns,
		// which no navigation link reaches and only this view can write.
		await chooseConflictVersion(popover, "mine");
		// The stripe keeps its place and says the decision is made, the way it does in an article.
		await expect(fragment.getByRole("button", { exact: true, name: RESOLVED_STRIPE }).first()).toBeVisible({
			timeout: GIT_UI,
		});
		await expect
			.poll(async () => await readWorkdirFile(sharedPage, path(FRAGMENT)), { timeout: GIT_UI })
			.not.toContain("<<<<<<<");
	});

	test("a template with the same dispute open is not offered for a new article", async ({
		catalogPage,
		sharedPage,
	}) => {
		await raiseConflict(catalogPage, sharedPage, TEMPLATE, TEMPLATE_TITLE);

		await sharedPage.getByTestId("article-templates").click();

		const template = sharedPage.getByRole("menuitem", { name: TEMPLATE_TITLE });
		await expect(template).toBeVisible({ timeout: GIT_UI });
		await expect(template).toHaveAttribute("data-disabled", "");
	});

	// The inbox edits its notes in a panel over an article, which is the one place where the window
	// has two articles to be measured against and only one of them is the note.
	test("a note is answered in the inbox panel, measured against the note", async ({ catalogPage, sharedPage }) => {
		await raiseConflict(catalogPage, sharedPage, NOTE, NOTE_TITLE);

		// The row names the note and opens the inbox, the way a fragment's row opens the fragment.
		await catalogPage.git().openPublish();
		await catalogPage.git().publishTab.getByText(NOTE_TITLE, { exact: true }).click();

		const inbox = sharedPage.getByRole("dialog", { name: "Inbox" });
		await expect(inbox.getByText(NOTE_TITLE, { exact: true })).toBeVisible({ timeout: GIT_UI });

		// The row says the note holds a conflict, and the preview under it shows the reader's own
		// version rather than printing every side of the dispute as if it were prose.
		const mark = inbox.getByRole("img", { name: "Article has unresolved conflicts" });
		await expect(mark).toBeVisible();
		// Beside the title, not inside it: in the title it wrapped to its own line and its label was
		// read out as part of the name.
		const [markBox, titleBox] = [
			await mark.boundingBox(),
			await inbox.getByText(NOTE_TITLE, { exact: true }).boundingBox(),
		];
		expect(markBox.y).toBeLessThan(titleBox.y + titleBox.height);
		expect(markBox.x).toBeGreaterThan(titleBox.x);
		await expect(inbox.getByText(MINE, { exact: true })).toBeVisible();
		await expect(inbox.getByText(INCOMING, { exact: true })).toBeHidden();

		await inbox.getByRole("button", { name: "Actions" }).first().click();
		await sharedPage.getByRole("menuitem", { name: "Edit" }).click();

		const note = sharedPage.getByRole("region", { name: NOTE_TITLE });
		const stripe = note.getByRole("button", { exact: true, name: CONFLICT_STRIPE }).first();
		await expect(stripe).toBeVisible({ timeout: GIT_UI });

		await stripe.click();
		const popover = sharedPage.getByRole("dialog", { name: CONFLICT_STRIPE });
		await expect(popover).toBeVisible({ timeout: GIT_UI });
		const [popoverBox, noteBox] = [await popover.boundingBox(), await note.boundingBox()];
		expect(popoverBox.width).toBeLessThan(noteBox.width * 1.2);
		// And not a window of its own width either: it answers a conflict in the note, so it covers it.
		expect(popoverBox.width).toBeGreaterThan(noteBox.width * 0.8);
	});
});
