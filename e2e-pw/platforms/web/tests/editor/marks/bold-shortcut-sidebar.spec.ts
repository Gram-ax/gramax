import { md } from "@utils/utils";
import { editorTest } from "@web/fixtures/editor.fixture";
import { expect } from "playwright/test";

/**
 * Ctrl+B / Cmd+B in the editor makes the selection bold and leaves the left navigation alone.
 *
 * The sidebar of `ics-ui-kit` toggles itself on the same key from a `window` listener, and Gramax turns that toggle
 * into «pin the navigation». Without a guard the editor's bold shortcut also pinned a collapsed navigation (#1037).
 * The navigation's state lives in `localStorage` (`SidebarsIsPin`) and is mirrored on `<html data-left-sidebar-pinned>`.
 */
editorTest.describe("Bold shortcut and the left navigation", () => {
	editorTest("Ctrl+B in the editor does not pin a collapsed navigation", async ({ editor, sharedPage }) => {
		await sharedPage.evaluate(() => localStorage.setItem("SidebarsIsPin", "false"));
		await sharedPage.reload();
		await expect(sharedPage.locator("html")).toHaveAttribute("data-left-sidebar-pinned", "false");

		await editor.setMarkdown(md`text(*)`);
		await editor.press("Shift+Home");
		await editor.press("Control+b");

		await editor.assertMarkdown(md`**text**`);
		await expect(sharedPage.locator("html")).toHaveAttribute("data-left-sidebar-pinned", "false");
	});
});
