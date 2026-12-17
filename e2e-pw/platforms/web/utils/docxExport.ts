import { readFile } from "node:fs/promises";
import type { Page } from "@playwright/test";
import JSZip from "jszip";

/** Exports the open article to DOCX from the export tab of the share popover. */
export const exportArticleToDocx = async (page: Page): Promise<JSZip> => {
	await page.getByRole("button", { name: "Share", exact: true }).click();
	const popover = page.getByRole("dialog");
	await popover.getByRole("radio", { name: "Export", exact: true }).click();
	await popover.getByRole("tab", { name: "Article", exact: true }).click();
	await popover.getByRole("radio", { name: "Word (DOCX)", exact: true }).click();
	const download = page.waitForEvent("download");
	await popover.getByRole("button", { name: "Download DOCX" }).click();
	return JSZip.loadAsync(await readFile(await (await download).path()));
};
