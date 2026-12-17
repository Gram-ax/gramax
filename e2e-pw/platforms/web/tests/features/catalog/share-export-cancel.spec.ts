import { expect, type Page, type Route } from "@playwright/test";
import { catalogTest as test } from "@web/fixtures/catalog.fixture";
import type { FileTree } from "@web/utils";

/**
 * The PDF export waits for the pictures of a salt mockup before it lays out pages, so a picture that never
 * arrives holds the export in progress for as long as the scenario needs — up to the export's own 10s limit.
 */
const HELD_PICTURE = "https://picture.e2e.test/held.png";
const PLANTUML_ROUTE = "**/convert/plantuml";
const ARTICLE_TEXT = "Text of the article.";

test.use({
	startUrl: "/share-cancel/article",
	files: {
		"share-cancel": {
			".doc-root.yml": "title: Share cancel\n",
			"article.md": `---\ntitle: Article\n---\n\n${ARTICLE_TEXT}\n\n\`\`\`salt\n{+\n  <img:${HELD_PICTURE}>\n}\n\`\`\`\n`,
			"diagram.md": "---\ntitle: Diagram\n---\n\n```plant-uml\n@startuml\nAlice -> Bob\n@enduml\n```\n",
		} satisfies FileTree,
	},
});

const heldRoutes: Route[] = [];
const holdRoute = (route: Route) => {
	heldRoutes.push(route);
};

test.beforeEach(async ({ sharedPage }) => {
	await sharedPage.route(HELD_PICTURE, holdRoute);
});

test.afterEach(async ({ sharedPage }) => {
	await sharedPage.unroute(HELD_PICTURE, holdRoute);
	await sharedPage.unroute(PLANTUML_ROUTE, holdRoute);
	for (const route of heldRoutes.splice(0)) await route.abort().catch(() => undefined);
	await sharedPage.evaluate(() => {
		const win = window as typeof window & {
			e2eOrigZip?: typeof window.debug.zip;
			e2eZipAborted?: boolean;
			e2eResolveZip?: (value: boolean) => void;
		};
		win.e2eResolveZip?.(false);
		delete win.e2eResolveZip;
		if (win.e2eOrigZip) {
			window.debug.zip = win.e2eOrigZip;
			delete win.e2eOrigZip;
		}
		delete win.e2eZipAborted;
	});
	if (await sharedPage.getByRole("dialog").count()) await sharedPage.keyboard.press("Escape");
	await expect(sharedPage.getByRole("dialog")).toHaveCount(0);
	await sharedPage.evaluate(() => {
		localStorage.removeItem("exportPdfProps");
		localStorage.removeItem("exportDocxProps");
	});
});

/** Starts a PDF of the open article and returns once the popover reports it in progress. */
const startPdfExport = async (page: Page) => {
	await page.getByRole("button", { name: "Share", exact: true }).click();
	const popover = page.getByRole("dialog");
	await popover.getByRole("radio", { name: "Export", exact: true }).click();
	await popover.getByRole("tab", { name: "Article", exact: true }).click();
	await popover.getByRole("radio", { name: "PDF", exact: true }).click();
	await popover.getByRole("button", { name: "Download PDF" }).click();

	await expect(popover.getByRole("button", { name: "Downloading", exact: true })).toBeDisabled();
	await expect(popover.getByRole("progressbar", { name: "Downloading" })).toBeVisible();
	// The export renders its own copy of the article next to the editor's.
	await expect(page.getByText(ARTICLE_TEXT, { exact: true })).toHaveCount(2);
	return popover;
};

test.describe("Cancelling a PDF export in the share popover", () => {
	test("stops the export on Cancel and offers the download again", async ({ sharedPage }) => {
		const popover = await startPdfExport(sharedPage);

		await popover.getByRole("button", { name: "Cancel", exact: true }).click();

		await expect(popover.getByRole("button", { name: "Download PDF" })).toBeEnabled();
		await expect(popover.getByRole("button", { name: "Cancel", exact: true })).toHaveCount(0);
		await expect(sharedPage.getByText(ARTICLE_TEXT, { exact: true })).toHaveCount(1);
	});

	test("keeps the export running when switching tabs or closing the popover, and cancels after reopening", async ({
		sharedPage,
	}) => {
		const popover = await startPdfExport(sharedPage);

		await popover.getByRole("radio", { name: "Share", exact: true }).click();
		await expect(sharedPage.getByText(ARTICLE_TEXT, { exact: true })).toHaveCount(2);

		await sharedPage.keyboard.press("Escape");
		await expect(sharedPage.getByRole("dialog")).toHaveCount(0);
		await expect(sharedPage.getByText(ARTICLE_TEXT, { exact: true })).toHaveCount(2);

		await sharedPage.getByRole("button", { name: "Share", exact: true }).click();
		const reopened = sharedPage.getByRole("dialog");
		await reopened.getByRole("radio", { name: "Export", exact: true }).click();
		await expect(reopened.getByRole("button", { name: "Downloading", exact: true })).toBeDisabled();
		await expect(reopened.getByRole("progressbar", { name: "Downloading" })).toBeVisible();

		await reopened.getByRole("button", { name: "Cancel", exact: true }).click();
		await expect(reopened.getByRole("button", { name: "Download PDF" })).toBeEnabled();
		await expect(reopened.getByRole("button", { name: "Cancel", exact: true })).toHaveCount(0);
		await expect(sharedPage.getByText(ARTICLE_TEXT, { exact: true })).toHaveCount(1);
	});
});

test.describe("Cancelling a ZIP export in the share popover", () => {
	test("shows progress, stops on Cancel, and does not download a file", async ({ sharedPage }) => {
		await sharedPage.evaluate(() => {
			const win = window as typeof window & {
				e2eOrigZip?: typeof window.debug.zip;
				e2eZipAborted?: boolean;
				e2eResolveZip?: (value: boolean) => void;
			};
			win.e2eOrigZip = window.debug.zip;
			win.e2eZipAborted = false;
			window.debug.zip = (_catalogName, options) =>
				new Promise<boolean>((resolve) => {
					win.e2eResolveZip = resolve;
					options?.onProgress?.(35);
					options?.signal?.addEventListener(
						"abort",
						() => {
							win.e2eZipAborted = true;
							resolve(false);
						},
						{ once: true },
					);
				});
		});

		let downloaded = false;
		const onDownload = () => {
			downloaded = true;
		};
		sharedPage.on("download", onDownload);
		try {
			await sharedPage.getByRole("button", { name: "Share", exact: true }).click();
			const popover = sharedPage.getByRole("dialog");
			await popover.getByRole("radio", { name: "Export", exact: true }).click();
			await popover.getByRole("tab", { name: "Catalog", exact: true }).click();
			await popover.getByRole("radio", { name: "ZIP archive", exact: true }).click();
			await popover.getByRole("button", { name: "Download archive" }).click();

			await expect(popover.getByRole("button", { name: "Downloading", exact: true })).toBeDisabled();
			const bar = popover.getByRole("progressbar", { name: "Downloading" });
			await expect(bar).toBeVisible();
			await expect(bar).toHaveAttribute("aria-valuenow", "35");

			// Closing the popover must not abort the ZIP export
			await sharedPage.keyboard.press("Escape");
			await expect(sharedPage.getByRole("dialog")).toHaveCount(0);
			expect(await sharedPage.evaluate(() => (window as { e2eZipAborted?: boolean }).e2eZipAborted)).toBe(false);

			await sharedPage.getByRole("button", { name: "Share", exact: true }).click();
			const reopened = sharedPage.getByRole("dialog");
			const reopenedBar = reopened.getByRole("progressbar", { name: "Downloading" });
			await expect(reopenedBar).toBeVisible();
			await expect(reopenedBar).toHaveAttribute("aria-valuenow", "35");

			await reopened.getByRole("button", { name: "Cancel", exact: true }).click();

			await expect(reopened.getByRole("button", { name: "Download archive" })).toBeEnabled();
			await expect(reopened.getByRole("button", { name: "Cancel", exact: true })).toHaveCount(0);
			await expect
				.poll(() => sharedPage.evaluate(() => (window as { e2eZipAborted?: boolean }).e2eZipAborted))
				.toBe(true);
			expect(downloaded).toBe(false);
		} finally {
			sharedPage.off("download", onDownload);
		}
	});
});

test.describe("Cancelling a DOCX export in the share popover", () => {
	test("shows progress, stops on Cancel, and offers the download again", async ({ sharedPage }) => {
		await sharedPage.route(PLANTUML_ROUTE, holdRoute);

		let downloaded = false;
		const onDownload = () => {
			downloaded = true;
		};
		sharedPage.on("download", onDownload);
		try {
			await sharedPage.getByRole("button", { name: "Share", exact: true }).click();
			const popover = sharedPage.getByRole("dialog");
			await popover.getByRole("radio", { name: "Export", exact: true }).click();
			await popover.getByRole("tab", { name: "Catalog", exact: true }).click();
			await popover.getByRole("radio", { name: "Word (DOCX)", exact: true }).click();
			await popover.getByRole("button", { name: "Download DOCX" }).click();

			await expect(popover.getByRole("button", { name: "Downloading", exact: true })).toBeDisabled();
			await expect(popover.getByRole("progressbar", { name: "Downloading" })).toBeVisible();

			// Switching tabs and closing the popover must keep the DOCX export running
			await popover.getByRole("radio", { name: "Share", exact: true }).click();
			await sharedPage.keyboard.press("Escape");
			await expect(sharedPage.getByRole("dialog")).toHaveCount(0);

			await sharedPage.getByRole("button", { name: "Share", exact: true }).click();
			const reopened = sharedPage.getByRole("dialog");
			await reopened.getByRole("radio", { name: "Export", exact: true }).click();
			await expect(reopened.getByRole("button", { name: "Downloading", exact: true })).toBeDisabled();
			await expect(reopened.getByRole("progressbar", { name: "Downloading" })).toBeVisible();

			await reopened.getByRole("button", { name: "Cancel", exact: true }).click();

			await expect(reopened.getByRole("button", { name: "Download DOCX" })).toBeEnabled();
			await expect(reopened.getByRole("button", { name: "Cancel", exact: true })).toHaveCount(0);
			expect(downloaded).toBe(false);
		} finally {
			sharedPage.off("download", onDownload);
		}
	});
});
