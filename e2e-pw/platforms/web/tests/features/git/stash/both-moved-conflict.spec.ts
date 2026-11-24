import { expect, type Page } from "@playwright/test";
import { GIT_CALL, GIT_SYNC, GIT_UI } from "@utils/budgets";
import { commitToRemote, type GitlabProject, nextTempRepoName } from "@utils/gitlab";
import { gitTest as test } from "@web/fixtures/git.fixture";
import type CatalogPage from "@web/pom/catalog.page";
import { chooseConflictVersion, conflictPanel } from "@web/pom/conflict-panel.pom";
import { hookCatalogPage } from "@web/utils/hookPages";
import { remoteCatalogUrl } from "../catalog-setup";
import {
	fileExists,
	moveWorkdirFile,
	readIndexChanges,
	readRepoState,
	readWorkdirFile,
	waitForIndexed,
	writeWorkdirFile,
} from "./stash-helpers";
import { prepareStashCatalog } from "./stash-setup";

test.use({ isolated: false });
test.describe.configure({ mode: "serial" });

let catalogName: string;
let project: GitlabProject;

const path = (file: string) => `${catalogName}/${file}`;

type Manifest = {
	files: Record<string, { placement?: Record<string, string>; unresolvedCount: number }>;
	operations: Record<string, unknown>;
};

const readManifest = async (page: Page): Promise<Manifest> =>
	JSON.parse(await readWorkdirFile(page, path(".git/gramax/conflicts.json")));

const index = (title: string) => `---\ntitle: ${title}\n---\n`;

const syncIntoArticles = async (catalogPage: CatalogPage) => {
	await catalogPage.git().sync();
	await expect(catalogPage.git().syncConflictAlert).toBeVisible({ timeout: GIT_SYNC });
	await catalogPage.git().syncConflictAlert.getByRole("button", { name: "Resolve conflict" }).click();
	await expect(catalogPage.git().syncConflictAlert).toBeHidden({ timeout: GIT_UI });
	await expect(catalogPage.git().conflictResolver).toBeHidden();
};

/** Opened by address: the publish panel the sync leaves open covers the navigation. */
const openPlacement = async (catalogPage: CatalogPage, page: Page, article: string) => {
	await catalogPage.goto(remoteCatalogUrl(catalogName, article));
	await catalogPage.waitForLoad();
	// biome-ignore lint/plugin: the move mark is drawn beside the breadcrumb and has no accessible root of its own
	const stripe = page.locator(".article-move-mark").getByRole("button", { name: /^Conflict( resolved)?$/ });
	await expect(stripe).toBeVisible({ timeout: GIT_UI });
	await stripe.click();
	await expect(conflictPanel(page)).toBeVisible({ timeout: GIT_UI });
	return conflictPanel(page);
};

test.describe("an article both sides moved", () => {
	test.beforeAll(async ({ sharedPage, basePage, startUrl }, testInfo) => {
		const catalogPage = await hookCatalogPage({ sharedPage, basePage, startUrl }, testInfo);
		catalogName = nextTempRepoName(testInfo.workerIndex);
		project = await prepareStashCatalog(catalogPage, sharedPage, { name: catalogName });
		await commitToRemote(
			project.id,
			[
				{ action: "create", content: index("Mine folder"), filePath: "mine/_index.md" },
				{ action: "create", content: index("Theirs folder"), filePath: "theirs/_index.md" },
				{ action: "create", content: index("Guide"), filePath: "guide/_index.md" },
				{ action: "create", content: `${index("Start")}\nFirst steps.\n`, filePath: "guide/start.md" },
				{ action: "create", content: "not really a picture", filePath: "guide/scheme.png" },
			],
			"e2e: folders to move into",
		);
		await catalogPage.goto(remoteCatalogUrl(catalogName));
		await catalogPage.waitForLoad();
		await catalogPage.git().sync();
		await expect.poll(() => fileExists(sharedPage, path("guide/start.md")), { timeout: GIT_SYNC }).toBe(true);
	});

	test("stands at my place until the reader takes the other one", async ({ catalogPage, sharedPage }) => {
		await catalogPage.goto(remoteCatalogUrl(catalogName));
		await catalogPage.waitForLoad();
		await moveWorkdirFile(sharedPage, path("test.md"), path("mine/test.md"));
		await waitForIndexed(sharedPage, path("mine/test.md"));
		await commitToRemote(
			project.id,
			[{ action: "move", filePath: "theirs/test.md", previousPath: "test.md" }],
			"e2e: the repository moves the article elsewhere",
		);

		await syncIntoArticles(catalogPage);

		await test.step("the catalog holds it once, at my place, with the question open", async () => {
			await expect.poll(() => fileExists(sharedPage, path("theirs/test.md")), { timeout: GIT_CALL }).toBe(false);
			expect(await fileExists(sharedPage, path("mine/test.md"))).toBe(true);
			const record = (await readManifest(sharedPage)).files["mine/test.md"];
			expect(record?.placement).toMatchObject({
				from: "test.md",
				incoming: "theirs/test.md",
				mine: "mine/test.md",
			});
			expect(record?.unresolvedCount).toBe(1);
		});

		await test.step("taking the other place moves it there at once", async () => {
			const panel = await openPlacement(catalogPage, sharedPage, "mine/test");
			await expect(panel.getByRole("heading", { name: "Conflict: you both moved the article" })).toBeVisible();
			await chooseConflictVersion(panel, "incoming");

			await expect.poll(() => fileExists(sharedPage, path("theirs/test.md")), { timeout: GIT_CALL }).toBe(true);
			expect(await fileExists(sharedPage, path("mine/test.md"))).toBe(false);
			expect((await readManifest(sharedPage)).files["theirs/test.md"]?.unresolvedCount).toBe(0);
		});

		await test.step("the place can still be changed, and the article follows each answer", async () => {
			await chooseConflictVersion(await openPlacement(catalogPage, sharedPage, "theirs/test"), "mine");
			await expect.poll(() => fileExists(sharedPage, path("mine/test.md")), { timeout: GIT_CALL }).toBe(true);
			expect(await fileExists(sharedPage, path("theirs/test.md"))).toBe(false);

			await chooseConflictVersion(await openPlacement(catalogPage, sharedPage, "mine/test"), "incoming");
			await expect.poll(() => fileExists(sharedPage, path("theirs/test.md")), { timeout: GIT_CALL }).toBe(true);
		});

		// The repository already has it there: once the next sync finishes the operation, nothing of the
		// move is left in the index.
		await test.step("the next sync finishes it, with nothing to publish", async () => {
			await catalogPage.goto(remoteCatalogUrl(catalogName));
			await catalogPage.waitForLoad();
			await catalogPage.git().sync();
			await expect
				.poll(async () => (await readManifest(sharedPage)).operations, { timeout: GIT_SYNC })
				.toEqual({});
			expect((await readManifest(sharedPage)).files).toEqual({});
			expect((await readRepoState(sharedPage, catalogName)).value).toBe("default");
			const changes = await readIndexChanges(sharedPage, catalogName);
			expect(changes.filter((change) => change.includes("test.md"))).toEqual([]);
		});
	});

	test("a folder both sides moved goes as a whole, with one answer", async ({ catalogPage, sharedPage }) => {
		await catalogPage.goto(remoteCatalogUrl(catalogName));
		await catalogPage.waitForLoad();
		await moveWorkdirFile(sharedPage, path("guide/_index.md"), path("mine/guide/_index.md"));
		await moveWorkdirFile(sharedPage, path("guide/start.md"), path("mine/guide/start.md"));
		await moveWorkdirFile(sharedPage, path("guide/scheme.png"), path("mine/guide/scheme.png"));
		await waitForIndexed(sharedPage, path("mine/guide/start.md"));
		await writeWorkdirFile(sharedPage, path("mine/guide/start.md"), `${index("Start")}\nFirst steps, mine.\n`);
		await waitForIndexed(sharedPage, path("mine/guide/start.md"));
		await commitToRemote(
			project.id,
			[
				{ action: "move", filePath: "theirs/guide/_index.md", previousPath: "guide/_index.md" },
				{ action: "move", filePath: "theirs/guide/start.md", previousPath: "guide/start.md" },
				{ action: "move", filePath: "theirs/guide/scheme.png", previousPath: "guide/scheme.png" },
			],
			"e2e: the repository moves the folder elsewhere",
		);

		await syncIntoArticles(catalogPage);

		const panel = await openPlacement(catalogPage, sharedPage, "mine/guide/start");
		await expect(panel.getByRole("heading", { name: "Conflict: you both moved the folder" })).toBeVisible();
		await chooseConflictVersion(panel, "mine");

		await expect
			.poll(async () => (await readRepoState(sharedPage, catalogName)).value, { timeout: GIT_CALL })
			.toBe("default");
		expect(await fileExists(sharedPage, path("mine/guide/start.md"))).toBe(true);
		expect(await fileExists(sharedPage, path("theirs/guide/start.md"))).toBe(false);
		expect(await fileExists(sharedPage, path("theirs/guide/_index.md"))).toBe(false);
		// The picture of the folder goes with its articles, without a question or a file view of its own.
		expect(await fileExists(sharedPage, path("mine/guide/scheme.png"))).toBe(true);
		expect(await fileExists(sharedPage, path("theirs/guide/scheme.png"))).toBe(false);

		await catalogPage.git().publish("e2e: the folder where I put it");
		await expect.poll(() => readIndexChanges(sharedPage, catalogName), { timeout: GIT_CALL }).toEqual([]);
		expect((await readManifest(sharedPage)).files).toEqual({});
	});
});
