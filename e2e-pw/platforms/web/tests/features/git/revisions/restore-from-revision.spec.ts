import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type GitSourceType from "@gramax/core/extensions/git/core/model/GitSourceType";
import { expect, type Locator, type Page } from "@playwright/test";
import { catalogTest as test } from "@web/fixtures/catalog.fixture";
import type { FileTree } from "@web/utils";

const CATALOG = "returns";
const HOST = "git.e2e.invalid";
// A 1×1 PNG: the returned article must bring its picture back.
const PICTURE = Buffer.from(
	"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNgYGAAAAAEAAE3lJnWAAAAAElFTkSuQmCC",
	"base64",
);

const COMMITS: { date: string; message: string; files: Record<string, string | Buffer | null> }[] = [
	{
		date: "2026-10-01T10:00:00Z",
		message: "c1: catalog with a section",
		files: {
			".doc-root.yaml": "title: Возврат\n",
			"a.md": "---\ntitle: Статья А\n---\n\nА версия 1\n",
			"razdel/_index.md": "---\ntitle: Удаленный раздел\n---\n\nРаздел\n",
			"razdel/b.md": "---\ntitle: Статья Б\n---\n\nБ версия 1\n\n![Картинка Б](./b.png)\n",
			"razdel/b.png": PICTURE,
			"vtoroy/_index.md": "---\ntitle: Второй раздел\n---\n\nРаздел\n",
			"vtoroy/v.md": "---\ntitle: Статья В\n---\n\nВ версия 1\n",
		},
	},
	{
		date: "2026-10-02T10:00:00Z",
		message: "c2: spoil A",
		files: { "a.md": "---\ntitle: Статья А\n---\n\nА испорчена\n" },
	},
	{
		date: "2026-10-03T10:00:00Z",
		message: "c3: delete section",
		files: { "razdel/_index.md": null, "razdel/b.md": null, "razdel/b.png": null },
	},
	// Its own section for the section scenario: a test that returns `razdel` leaves it in the next test's git index.
	{
		date: "2026-10-04T10:00:00Z",
		message: "c4: delete the second section",
		files: { "vtoroy/_index.md": null, "vtoroy/v.md": null },
	},
];

const buildRepo = () => {
	const root = mkdtempSync(join(tmpdir(), "gx-restore-from-revision-"));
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
	return root;
};

const toTree = (dir: string): FileTree =>
	Object.fromEntries(
		readdirSync(dir, { withFileTypes: true }).map((entry) => {
			const path = join(dir, entry.name);
			return [entry.name, entry.isDirectory() ? toTree(path) : Array.from(readFileSync(path))];
		}),
	);

test.use({
	files: toTree(buildRepo()),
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

// Newest first, as History lists them: 0 — c4 deletes the second section, 1 — c3 deletes the first, 2 — c2 spoils A, 3 — c1.
const openCard = async (page: Page, index: number) => {
	await page.keyboard.press("Escape");
	const revisions = page.getByTestId("revision-item");
	if (!(await revisions.first().isVisible())) await page.getByTestId("tb-history").click();
	await expect(revisions.nth(3)).toBeVisible({ timeout: 60_000 });
	await revisions.nth(index).hover();
	// The History panel is a dialog too, and its rows name the changed articles: the card is the one with the commit hash.
	const card = page.getByRole("dialog").filter({ has: page.getByRole("button", { name: /^[0-9a-f]{7}$/ }) });
	await expect(card).toBeVisible();
	return card;
};

const restoreButtonOf = async (card: Locator, title: string) => {
	await card.getByText(title, { exact: true }).hover();
	return card.getByRole("button", { name: "Restore", exact: true });
};

const tree = (page: Page) => page.getByRole("navigation", { name: "Catalog navigation" });
const article = (page: Page) => page.getByTestId("article-editor");
const pathname = (page: Page) => page.evaluate(() => decodeURIComponent(location.pathname));

test.describe("Return as it was before this change", () => {
	test("brings a deleted article back with its section and picture", async ({ catalogPage, sharedPage }) => {
		await sharedPage.route(/git-proxy/, (route) => route.abort());
		await catalogPage.goto(`/${CATALOG}/a`);
		await catalogPage.waitForLoad();
		const card = await openCard(sharedPage, 1);

		await (await restoreButtonOf(card, "Статья Б")).click();

		await expect.poll(() => pathname(sharedPage)).toContain("razdel/b");
		await expect.poll(() => pathname(sharedPage)).not.toContain(":commit-");
		await expect(article(sharedPage)).toContainText("Б версия 1");
		await expect(article(sharedPage).getByRole("img", { name: "Картинка Б" })).toHaveJSProperty("naturalWidth", 1);
		await expect(tree(sharedPage).getByText("Удаленный раздел")).toBeVisible();
	});

	test("brings a deleted section back with all its articles", async ({ catalogPage, sharedPage }) => {
		await sharedPage.route(/git-proxy/, (route) => route.abort());
		await catalogPage.goto(`/${CATALOG}/a`);
		await catalogPage.waitForLoad();
		const card = await openCard(sharedPage, 0);

		await card.getByText("Второй раздел", { exact: true }).hover();
		await card.getByRole("button", { name: "Restore the whole section" }).click();

		await expect(tree(sharedPage).getByText("Второй раздел")).toBeVisible();
		await expect(tree(sharedPage).getByText("Статья В", { exact: true })).toBeVisible();
	});

	test("takes a spoiled article back to the version before the change, then guards the result", async ({
		catalogPage,
		sharedPage,
	}) => {
		await sharedPage.route(/git-proxy/, (route) => route.abort());
		await catalogPage.goto(`/${CATALOG}/a`);
		await catalogPage.waitForLoad();
		const card = await openCard(sharedPage, 2);

		await (await restoreButtonOf(card, "Статья А")).click();
		await expect(article(sharedPage)).toContainText("А версия 1");

		// The returned article is an unpublished change now: returning over it again would lose it.
		const again = await openCard(sharedPage, 2);
		await expect(await restoreButtonOf(again, "Статья А")).toBeDisabled();
	});
});
