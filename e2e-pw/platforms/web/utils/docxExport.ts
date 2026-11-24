import { readFile } from "node:fs/promises";
import type { Page } from "@playwright/test";
import JSZip from "jszip";

/**
 * Exports the article to DOCX from an open Export submenu: the menu item opens the settings dialog,
 * and the file downloads only from its button.
 */
export const exportArticleToDocx = async (page: Page): Promise<JSZip> => {
	await page.getByRole("menuitem", { name: /Article to DOCX/i }).click();
	const download = page.waitForEvent("download");
	await page.getByRole("button", { name: "Download DOCX" }).click();
	return JSZip.loadAsync(await readFile(await (await download).path()));
};
