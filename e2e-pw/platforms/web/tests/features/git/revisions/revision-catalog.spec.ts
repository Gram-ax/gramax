import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type GitSourceType from "@gramax/core/extensions/git/core/model/GitSourceType";
import { expect, type Locator, type Page } from "@playwright/test";
import { catalogTest as test } from "@web/fixtures/catalog.fixture";
import type CatalogPage from "@web/pom/catalog.page";
import type { FileTree } from "@web/utils";

const CATALOG = "archive";
const HOST = "git.e2e.invalid";

const COMMITS: { date: string; message: string; files: Record<string, string | null> }[] = [
	{
		date: "2026-10-01T10:00:00Z",
		message: "c1: catalog with a section",
		files: {
			".doc-root.yaml": "title: Архив\n",
			"a.md": "---\ntitle: Статья А\n---\n\nА версия 1\n",
			"razdel/_index.md": "---\ntitle: Удаленный раздел\n---\n\nРаздел\n",
			"razdel/b.md": "---\ntitle: Статья Б\n---\n\nБ версия 1\n",
		},
	},
	{
		date: "2026-10-02T10:00:00Z",
		message: "c2: edit A",
		files: { "a.md": "---\ntitle: Статья А\n---\n\nА версия 2\n" },
	},
	{
		date: "2026-10-03T10:00:00Z",
		message: "c3: delete section",
		files: { "razdel/_index.md": null, "razdel/b.md": null },
	},
	{
		date: "2026-10-04T10:00:00Z",
		message: "c4: edit A",
		files: { "a.md": "---\ntitle: Статья А\n---\n\nА версия 3\n" },
	},
];

const buildRepo = () => {
	const root = mkdtempSync(join(tmpdir(), "gx-revision-catalog-"));
	const repo = join(root, CATALOG);
	mkdirSync(repo);
	const git = (args: string[], date?: string) =>
		execFileSync("git", ["-c", "user.name=e2e", "-c", "user.email=e2e@gram.ax", ...args], {
			cwd: repo,
			env: { ...process.env, GIT_AUTHOR_DATE: date ?? "", GIT_COMMITTER_DATE: date ?? "" },
		});
	git(["init", "-q", "-b", "master"]);
	git(["config", "gc.auto", "0"]);
	git(["remote", "add", "origin", `https://${HOST}/e2e/${CATALOG}.git`]);
	for (const commit of COMMITS) {
		for (const [path, content] of Object.entries(commit.files)) {
			const full = join(repo, path);
			if (content === null) rmSync(full);
			else {
				mkdirSync(dirname(full), { recursive: true });
				writeFileSync(full, content);
			}
		}
		git(["add", "-A"]);
		git(["commit", "-q", "-m", commit.message], commit.date);
	}
	git(["update-ref", "refs/remotes/origin/master", "HEAD"]);
	return { root, oids: git(["log", "--format=%H"]).toString().trim().split("\n") };
};

const toTree = (dir: string): FileTree =>
	Object.fromEntries(
		readdirSync(dir, { withFileTypes: true }).map((entry) => {
			const path = join(dir, entry.name);
			return [entry.name, entry.isDirectory() ? toTree(path) : Array.from(readFileSync(path))];
		}),
	);

// Newest first, as History lists them: 0 — c4 (HEAD), 1 — c3 deletes the section, 2 — c2, 3 — c1.
const { root: repoRoot, oids } = buildRepo();

test.use({
	files: toTree(repoRoot),
	startUrl: `/${CATALOG}/a`,
	isolated: true,
	source: {
		sourceType: "GitLab" as GitSourceType,
		userEmail: "e2e@gram.ax",
		userName: "e2e",
		token: "e2e-no-token",
		domain: HOST,
		protocol: "https",
		gitServerUsername: "git",
	},
});

const DELETED_SECTION = "Удаленный раздел";
const NAVIGATING_CLICK = 15_000;

const openHistory = async (catalogPage: CatalogPage, page: Page) => {
	await page.route(/git-proxy/, (route) => route.abort());
	await catalogPage.goto(`/${CATALOG}/a`);
	await catalogPage.waitForLoad();
	await page.getByTestId("tb-history").click();
	// biome-ignore lint/plugin: written on release before the rule, the element has no accessible name to select by yet
	const revisions = page.locator('[data-qa="qa-revision-item"]');
	await expect(revisions.nth(3)).toBeVisible({ timeout: 60_000 });
	return revisions;
};

const tree = (page: Page) => page.getByRole("navigation", { name: "Catalog navigation" });
const pathname = (page: Page) => page.evaluate(() => decodeURIComponent(location.pathname));
// biome-ignore lint/plugin: written on release before the rule, the element has no accessible name to select by yet
const article = (page: Page) => page.locator(".ProseMirror").first();

const expectCurrentTree = async (page: Page) => {
	await expect.poll(() => pathname(page)).not.toContain(":commit-");
	await expect(tree(page).getByText("Статья А", { exact: true })).toBeVisible();
	await expect(tree(page).getByText(DELETED_SECTION)).toHaveCount(0);
};

const search = (page: Page) => page.evaluate(() => location.search);

const expectRevisionCatalog = async (page: Page, index: number, article: string) => {
	await expect.poll(() => pathname(page)).toContain(`:commit-${oids[index]}/${article}`);
	await expect.poll(() => search(page)).toContain("diff=1");
};

const expectRevisionDiff = (page: Page) => expect(article(page)).toContainText(/А версия\s*1\s*2/);

const clickRevision = async (page: Page, revisions: Locator, index: number) => {
	await page.keyboard.press("Escape");
	if (!(await revisions.nth(index).isVisible())) await page.getByTestId("tb-history").click();
	await revisions.nth(index).click();
};

const slowDownRevisionOpening = (page: Page) =>
	page.evaluate(async () => {
		const commands = await window.debug.commands();
		const command = commands.versionControl.revision.getRevisionPathname as unknown as {
			do: (...args: unknown[]) => Promise<unknown>;
		};
		const open = command.do.bind(command);
		command.do = async (...args) => {
			await new Promise((resolve) => setTimeout(resolve, 1500));
			return open(...args);
		};
	});

test.describe("a revision from History", () => {
	test("shows the revision as opening until its page opens", async ({ catalogPage, sharedPage }) => {
		const revisions = await openHistory(catalogPage, sharedPage);
		await slowDownRevisionOpening(sharedPage);
		const opening = sharedPage.getByRole("status", { name: "Loading" });

		await clickRevision(sharedPage, revisions, 2);

		await expect(opening).toBeVisible();
		await expectRevisionCatalog(sharedPage, 2, "a");
		await expect(opening).toHaveCount(0);
	});

	test("opens in the catalog at its commit, with the tree of that commit", async ({ catalogPage, sharedPage }) => {
		const revisions = await openHistory(catalogPage, sharedPage);

		await clickRevision(sharedPage, revisions, 2);
		await expectRevisionCatalog(sharedPage, 2, "a");
		await expect(tree(sharedPage).getByText(DELETED_SECTION)).toBeVisible();
		await expectRevisionDiff(sharedPage);

		// The section is gone at c3 and the article did not change there: it stays open.
		await clickRevision(sharedPage, revisions, 1);
		await expectRevisionCatalog(sharedPage, 1, "a");
		await expect(tree(sharedPage).getByText(DELETED_SECTION)).toHaveCount(0);

		await clickRevision(sharedPage, revisions, 0);
		await expect(article(sharedPage)).toContainText("А версия 3");
		await expectCurrentTree(sharedPage);
	});

	test("opens the article the revision changed when the open one did not change", async ({
		catalogPage,
		sharedPage,
	}) => {
		const revisions = await openHistory(catalogPage, sharedPage);
		await catalogPage.goto(`/${CATALOG}:commit-${oids[2]}/razdel/b`);
		await catalogPage.waitForLoad();
		await expect(sharedPage.getByText("Б версия 1", { exact: true })).toBeVisible();

		await clickRevision(sharedPage, revisions, 2);
		await expectRevisionCatalog(sharedPage, 2, "a");
		await expectRevisionDiff(sharedPage);
	});

	test("opens an article from the revision files in the catalog at that revision", async ({
		catalogPage,
		sharedPage,
	}) => {
		const revisions = await openHistory(catalogPage, sharedPage);
		await revisions.nth(2).hover();
		const revisionCard = sharedPage.getByRole("dialog").filter({ hasText: "c2: edit A" });
		await revisionCard.getByText("Статья А", { exact: true }).click({ timeout: NAVIGATING_CLICK });
		await expectRevisionCatalog(sharedPage, 2, "a");
		await expect(tree(sharedPage).getByText(DELETED_SECTION)).toBeVisible();
	});

	test("opens a deleted article from the revision files in the current catalog", async ({
		catalogPage,
		sharedPage,
	}) => {
		const revisions = await openHistory(catalogPage, sharedPage);
		await revisions.nth(1).hover();
		await sharedPage.getByText("Статья Б", { exact: true }).click({ timeout: NAVIGATING_CLICK });
		await expect.poll(() => pathname(sharedPage)).toContain("razdel/b");
		await expect.poll(() => search(sharedPage)).toContain(`scope=commit-${oids[1]}`);
		await expectCurrentTree(sharedPage);
	});
});

test.describe("History maximized to full screen", () => {
	// `sharedPage` is worker-scoped, so the viewport set here would leak into the next spec of the worker.
	let viewport: { width: number; height: number } | null = null;

	test.beforeEach(async ({ sharedPage }) => {
		viewport = sharedPage.viewportSize();
		await sharedPage.setViewportSize({ width: 1600, height: 900 });
	});

	test.afterEach(async ({ sharedPage }) => {
		if (viewport) await sharedPage.setViewportSize(viewport);
	});

	test("shows the revision card at full width on hover", async ({ catalogPage, sharedPage }) => {
		const revisions = await openHistory(catalogPage, sharedPage);
		await sharedPage.getByRole("button", { name: /^(Panel actions|Действия с панелью)$/ }).click();
		await sharedPage
			.getByRole("menuitem", { name: /^(Maximize to full screen|Развернуть на весь экран)$/ })
			.click();
		await expect.poll(async () => (await revisions.nth(2).boundingBox())?.width).toBeGreaterThan(1400);

		await revisions.nth(2).hover();
		const revisionCard = sharedPage.getByRole("dialog").filter({ hasText: "c2: edit A" });
		await expect(revisionCard).toBeVisible();

		const card = await revisionCard.boundingBox();
		expect(card?.width).toBeGreaterThanOrEqual(300);
		expect(card?.x).toBeGreaterThanOrEqual(0);
		expect((card?.x ?? 0) + (card?.width ?? 0)).toBeLessThanOrEqual(1600);
		await expect(revisionCard.getByText("Статья А", { exact: true })).toBeVisible();
	});
});
