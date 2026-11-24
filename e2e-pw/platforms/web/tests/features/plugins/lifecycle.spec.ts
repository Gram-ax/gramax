import { expect } from "@playwright/test";
import { catalogTest } from "@web/fixtures/catalog.fixture";
import { CATALOG, pluginDir, type TestWindow, TRACKER_PLUGIN_JS, workspacePlugins } from "./helpers";

catalogTest.use({
	startUrl: "/test-catalog",
	files: {
		...CATALOG,
		...workspacePlugins({ "tracker-plugin": pluginDir("tracker-plugin", TRACKER_PLUGIN_JS) }),
	},
});

catalogTest.describe("Plugin lifecycle", () => {
	// Reload clears the bootstrap dedup state so plugins load fresh after files are written.
	catalogTest.beforeEach(async ({ catalogPage }) => {
		await catalogPage.raw.reload({ waitUntil: "domcontentloaded" });
	});

	catalogTest("loads on boot, fires article:open and persists across a page reload", async ({ catalogPage }) => {
		await catalogTest.step("loads and sets window state on boot", async () => {
			await expect
				.poll(() => catalogPage.raw.evaluate(() => (window as TestWindow).__trackerPlugin?.loaded))
				.toBe(true);
		});

		await catalogTest.step("fires article:open event when article is rendered", async () => {
			await expect
				.poll(() => catalogPage.raw.evaluate(() => (window as TestWindow).__trackerPlugin?.articleOpenFired))
				.toBe(true);
		});

		await catalogTest.step("persists across a page reload", async () => {
			await catalogPage.raw.reload({ waitUntil: "domcontentloaded" });

			await expect
				.poll(() => catalogPage.raw.evaluate(() => (window as TestWindow).__trackerPlugin?.loaded))
				.toBe(true);
		});
	});
});
