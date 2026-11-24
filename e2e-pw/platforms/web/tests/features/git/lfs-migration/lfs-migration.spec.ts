import type { WorkspaceConfig } from "@ext/workspace/WorkspaceConfig";
import { expect, type Page } from "@playwright/test";
import { evaluateOnApp } from "@utils/app";
import { GIT_UI } from "@utils/budgets";
import { getSourceDataFromEnv, getTestRepoInfoFromEnv } from "@utils/source";
import { homeTest as test } from "@web/fixtures/home.fixture";
import { ClonePom } from "@web/pom/clone.pom";
import { GitPom } from "@web/pom/git.pom";
import { hookHomePage } from "@web/utils/hookPages";

// Isolated by hand: the hook below wipes the workspace the way `reset` does before an isolated file's
// first test, and `reset` then leaves the clone alone.
test.use({ source: "env", isolated: false });

const source = getSourceDataFromEnv();
const repo = getTestRepoInfoFromEnv();

const CATALOG_BUTTON = "No Index";
const LFS_TEST_PATTERN = "*.e2e-lfs-test";

const setWorkspaceLfsPatterns = async (page: Page, patterns: string[] | null) => {
	await evaluateOnApp(
		page,
		async (patterns) => {
			const app = await window.app!;
			const workspace = app.wm.current();
			const workspaceConfig = app.wm.getWorkspaceConfig(workspace.path())?.config;
			if (!workspaceConfig) throw new Error("Workspace config is not available");
			const currentConfig = workspaceConfig.inner();

			const git = patterns ? { ...(currentConfig.git ?? {}), lfs: { patterns } } : undefined;
			workspaceConfig.update({
				...currentConfig,
				git,
			} satisfies WorkspaceConfig);
			await workspaceConfig.save();
		},
		patterns,
	);
};

declare global {
	interface Window {
		collapseFrames: { heights: number[]; done: boolean };
	}
}

/**
 * Waits out the panel's own open/close animation. Only its own — the dialog subtree also carries the
 * skeletons' endless pulse, and waiting on that never returns.
 *
 * The panel is the one the trigger names in `aria-controls`, read by that id as `collapseFrames` reads it.
 */
const settle = (page: Page, panelId: string): Promise<void> =>
	expect
		.poll(() =>
			page.evaluate(
				(id) =>
					document
						.getElementById(id)
						?.getAnimations()
						.filter((a) => a.playState === "running").length ?? 0,
				panelId,
			),
		)
		.toBe(0);

/**
 * Heights of the disclosure panel, one per frame, from just before `collapse()` until two seconds
 * after it — long enough to cover the closing animation and whatever follows it.
 */
const collapseFrames = async (page: Page, panelId: string, collapse: () => Promise<void>): Promise<number[]> => {
	await page.evaluate((id) => {
		window.collapseFrames = { heights: [], done: false };
		const until = performance.now() + 2000;
		const tick = () => {
			window.collapseFrames.heights.push(document.getElementById(id)?.getBoundingClientRect().height ?? 0);
			if (performance.now() < until) requestAnimationFrame(tick);
			else window.collapseFrames.done = true;
		};
		requestAnimationFrame(tick);
	}, panelId);

	await collapse();
	await expect.poll(() => page.evaluate(() => window.collapseFrames.done)).toBe(true);

	return page.evaluate(() => window.collapseFrames.heights);
};

test.describe
	.serial("lfs migration", () => {
		// The patterns live in the workspace config, which outlives the file on this worker.
		test.afterAll(async ({ sharedPage }) => {
			await setWorkspaceLfsPatterns(sharedPage, null);
		});

		test.beforeAll(async ({ freshWorkspace, sharedPage, basePage, startUrl }, testInfo) => {
			test.setTimeout(testInfo.timeout * 3);
			await freshWorkspace();
			const homePage = await hookHomePage({ sharedPage, basePage, startUrl }, testInfo);

			const clone = new ClonePom(homePage);
			await clone.cloneCatalog({
				storage: source.domain,
				group: repo.group,
				repo: repo.testRepoNoIndex,
			});
			await clone.openCatalog(CATALOG_BUTTON);
		});

		test("sync without divergence shows no modal", async ({ basePage }) => {
			const page = basePage.raw;

			await page.getByRole("button", { name: CATALOG_BUTTON }).click();

			// Признак конца синка — остановившийся спиннер, а не «страница загрузилась»: сам синк
			// страницу не перезагружает, и без этого проверка «модалки нет» проходила бы до его начала.
			await new GitPom(page).sync();

			await basePage.assertNoModal();
			await expect(page.getByRole("alertdialog")).toBeHidden();
		});

		test("diverged patterns show modal with details, cancel applies nothing", async ({ basePage }) => {
			const page = basePage.raw;

			await page.getByRole("button", { name: CATALOG_BUTTON }).click();

			await setWorkspaceLfsPatterns(page, [LFS_TEST_PATTERN]);

			await new GitPom(page).clickSync();

			const dialog = page.getByRole("alertdialog");
			await expect(dialog).toBeVisible({ timeout: GIT_UI });
			await expect(dialog.getByText("Files need to be moved to new storage")).toBeVisible();

			const details = dialog.getByRole("button", { name: "Technical details" });
			await details.click();
			await expect(dialog.getByText(LFS_TEST_PATTERN, { exact: true })).toBeVisible();

			await dialog.getByRole("button", { name: "Remind me later" }).click();
			await expect(dialog).toBeHidden();
		});

		test("the details panel collapses once, without replaying its closing animation", async ({ basePage }) => {
			const page = basePage.raw;

			await page.getByRole("button", { name: CATALOG_BUTTON }).click();
			await basePage.waitForLoad();

			await new GitPom(page).clickSync();

			const dialog = page.getByRole("alertdialog");
			await expect(dialog).toBeVisible({ timeout: GIT_UI });

			const details = dialog.getByRole("button", { name: "Technical details" });
			const panelId = await details.getAttribute("aria-controls");
			if (!panelId) throw new Error("the disclosure trigger has to name its panel");

			await details.click();
			await expect(dialog.getByText(LFS_TEST_PATTERN, { exact: true })).toBeVisible();
			await settle(page, panelId);

			const frames = await collapseFrames(page, panelId, () => details.click());
			const trace = frames.map((height) => Math.round(height)).join(" ");

			expect(Math.max(...frames), "the panel has to be tall enough for a replay to show").toBeGreaterThan(20);

			const closed = frames.findIndex((height) => height < 0.5);
			expect(
				closed,
				`the details panel has to collapse to nothing; heights were ${trace}`,
			).toBeGreaterThanOrEqual(0);
			expect(
				Math.max(...frames.slice(closed)),
				`a collapsed panel may not come back; heights were ${trace}`,
			).toBeLessThan(0.5);

			await dialog.getByRole("button", { name: "Remind me later" }).click();
			await expect(dialog).toBeHidden();
		});
	});
