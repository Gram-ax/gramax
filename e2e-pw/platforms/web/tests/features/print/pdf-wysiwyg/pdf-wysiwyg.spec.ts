import { PRINT_CATALOG, PRINT_PREVIEW } from "@utils/budgets";
import { catalogTest } from "@web/fixtures/catalog.fixture";
import { readFileSync } from "fs";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { expect, type Locator, type Page } from "playwright/test";

/**
 * The PDF against the editor it was exported from: the same article must come out on paper laid out the way
 * the author sees it — every line of a paragraph ending on the same word, every image taking the same share
 * of the text column.
 *
 * The export lays pages out at 900px and its text column was 836px of that, while the editor's column is
 * `--article-max-width`, 780px. Every paragraph long enough to wrap wrapped elsewhere on paper, and an image
 * dragged to the edge of the column in the editor — which saves its width in pixels, `scale=780px` — was
 * printed 7% short of the paper's column, centred, with a gap either side.
 *
 * Runnable only because `NO_PRINT` (base.fixture) stops the export just before `window.print()`.
 */
const catalogFile = (name: string) => new URL(`./print-wysiwyg/${name}`, import.meta.url);

// `dir` reads text files only and would leave the image out, so the catalog is handed over file by file.
catalogTest.use({
	startUrl: "/print-wysiwyg/1-article",
	files: {
		"print-wysiwyg": {
			".doc-root.yml": readFileSync(catalogFile(".doc-root.yml"), "utf-8"),
			"_index.md": readFileSync(catalogFile("_index.md"), "utf-8"),
			"1-article.md": readFileSync(catalogFile("1-article.md"), "utf-8"),
			"wide.png": Array.from(readFileSync(catalogFile("wide.png"))),
		},
	},
});

// Headless Chromium hints glyphs fully at device scale 1 and so rounds every advance to a whole pixel; print lays
// the page out again under `zoom`, and the rounding alone moves line breaks. Desktop browsers place glyphs at
// subpixels, where only the column width decides a break — the CI runner is told to do the same.
catalogTest.use({
	launchOptions: [
		async ({ launchOptions }, use) =>
			use({ ...launchOptions, args: [...(launchOptions.args ?? []), "--font-render-hinting=none"] }),
		{ scope: "worker" },
	],
});

catalogTest.setTimeout(120_000);

const printPreview = (page: Page) => page.getByRole("region", { name: "Print preview" });
const closePreviewButton = (page: Page) => printPreview(page).getByRole("button", { name: "Close", exact: true });

catalogTest.afterEach(async ({ sharedPage }) => {
	const close = closePreviewButton(sharedPage);
	if (await close.count()) await close.click();
	await expect(printPreview(sharedPage)).toHaveCount(0, { timeout: PRINT_PREVIEW });
});

/** The editor's text column at its widest; below this window width the editor narrows it and wraps on its own. */
const EDITOR_COLUMN = 780;

const PARAGRAPHS = ["Первый абзац", "Второй абзац", "Третий абзац"];

const open = async (target: Locator) => {
	await expect(target).toBeVisible();
	await target.click();
};

/** A window wide enough for the editor's column to reach its full width. */
const openWideEditor = async (page: Page) => {
	await page.setViewportSize({ width: 1600, height: 1000 });
	const column = page.getByRole("paragraph").filter({ hasText: PARAGRAPHS[0] });
	await expect(column).toBeVisible();
	await expect.poll(() => column.evaluate((p) => p.getBoundingClientRect().width)).toBe(EDITOR_COLUMN);
	await expect(page.getByTestId("image")).toHaveCount(3);
};

const exportCatalogToPdf = async (page: Page) => {
	await open(page.getByRole("button", { name: "Share", exact: true }));
	const exportPopover = page.getByRole("dialog");
	await open(exportPopover.getByRole("radio", { name: "Export", exact: true }));
	await open(exportPopover.getByRole("tab", { name: "Catalog", exact: true }));
	await open(exportPopover.getByRole("radio", { name: "PDF", exact: true }));
	await open(page.getByRole("button", { name: /^Download PDF$/ }));
	await expect(closePreviewButton(page)).toBeVisible({ timeout: PRINT_CATALOG });
};

/** Each paragraph's rendered lines under `root`, whitespace dropped — the paper's text extraction keeps none of it at a break. */
const renderedLines = (page: Page, root: string) =>
	page.evaluate(
		({ root, starts }) =>
			starts.map((start) => {
				const paragraph = [...document.querySelectorAll(`${root} p`)].find((p) =>
					p.textContent.startsWith(start),
				);
				const lines = new Map<number, string>();
				const walker = document.createTreeWalker(paragraph, NodeFilter.SHOW_TEXT);
				const range = document.createRange();
				for (let node = walker.nextNode(); node; node = walker.nextNode()) {
					for (let i = 0; i < node.textContent.length; i++) {
						range.setStart(node, i);
						range.setEnd(node, i + 1);
						const top = Math.round(range.getClientRects()[0]?.top ?? Number.NaN);
						if (Number.isNaN(top)) continue;
						lines.set(top, (lines.get(top) ?? "") + node.textContent[i]);
					}
				}
				return [...lines.entries()].sort(([a], [b]) => a - b).map(([, line]) => line.replace(/\s/g, ""));
			}),
		{ root, starts: PARAGRAPHS },
	);

/** Each image's width as a share of the text column under `root`, in document order. */
const imageShares = (page: Page, root: string) =>
	page.evaluate(
		({ root, first }) => {
			const column = [...document.querySelectorAll(`${root} p`)]
				.find((p) => p.textContent.startsWith(first))
				.getBoundingClientRect().width;
			return [...document.querySelectorAll(`${root} [data-testid="image"] img`)].map(
				(img) => Math.round((img.getBoundingClientRect().width / column) * 100) / 100,
			);
		},
		{ root, first: PARAGRAPHS[0] },
	);

type PrintedLine = { text: string; left: number };

/** Roboto draws Cyrillic «к» and Latin «ĸ» with one glyph, and the PDF's text layer names it by the Latin one. */
const asTyped = (text: string) => text.replace(/ĸ/g, "к");

/** The printed file, read back line by line: text grouped by baseline, sheet after sheet, whitespace dropped. */
const printedLines = async (page: Page): Promise<PrintedLine[]> => {
	const pdf = await page.pdf({ format: "A4", printBackground: true, preferCSSPageSize: true });
	const document = await getDocument({ data: new Uint8Array(pdf) }).promise;

	const lines: PrintedLine[] = [];
	for (let index = 1; index <= document.numPages; index++) {
		const sheet = await document.getPage(index);
		const items = (await sheet.getTextContent()).items.filter(
			(item): item is { str: string; transform: number[] } => "str" in item && item.str.trim() !== "",
		);
		const byBaseline = new Map<number, { str: string; x: number }[]>();
		for (const item of items) {
			const baseline = Math.round(item.transform[5]);
			byBaseline.set(baseline, [...(byBaseline.get(baseline) ?? []), { str: item.str, x: item.transform[4] }]);
		}
		for (const [, parts] of [...byBaseline.entries()].sort(([a], [b]) => b - a)) {
			parts.sort((a, b) => a.x - b.x);
			lines.push({
				text: asTyped(parts.map((part) => part.str).join("")).replace(/\s/g, ""),
				left: parts[0].x,
			});
		}
	}
	return lines;
};

const linesOf = (printed: PrintedLine[], paragraph: string[]) => {
	const whole = paragraph.join("");
	return printed.filter((line) => line.text.length > 1 && whole.includes(line.text));
};

catalogTest.describe("The PDF export against the editor", () => {
	// The editor read once, one export and one PDF of it, compared every way the paper can differ. Each step
	// checks softly, so the report names every broken one of the same print.
	catalogTest("prints the article the way the editor lays it out", async ({ sharedPage, basePage }) => {
		await basePage.waitForLoad();
		await openWideEditor(sharedPage);
		const linesInEditor = await renderedLines(sharedPage, "#article");
		const sharesInEditor = await imageShares(sharedPage, "#article");

		await exportCatalogToPdf(sharedPage);
		const sharesInPrint = await imageShares(sharedPage, ".print-body .page-content");
		const printed = await printedLines(sharedPage);

		await catalogTest.step("Breaks every line of a paragraph where the editor does", async () => {
			// Several lines each, or equal line lists would say nothing about where the column ends.
			for (const paragraph of linesInEditor) expect.soft(paragraph.length).toBeGreaterThan(1);
			expect
				.soft(linesInEditor.map((paragraph) => linesOf(printed, paragraph).map((line) => line.text)))
				.toEqual(linesInEditor);
		});

		await catalogTest.step("Prints each image at the share of the column it takes in the editor", async () => {
			// Dragged to the column's edge, left at its own size (wider than the column), dragged to half.
			expect.soft(sharesInEditor).toEqual([1, 1, 0.5]);
			expect.soft(sharesInPrint).toEqual(sharesInEditor);
		});

		await catalogTest.step("Leaves a 14mm margin either side of the text on the sheet", async () => {
			const firstParagraph = linesOf(printed, linesInEditor[0]);
			// A4 is 210mm across: the page box is laid out at 900px and scaled onto it, and the column is the editor's.
			const margin = ((900 - EDITOR_COLUMN) / 2 / 900) * 210;
			const mm = (points: number) => (points / 72) * 25.4;
			expect.soft(firstParagraph.length).toBeGreaterThan(1);
			for (const line of firstParagraph) expect.soft(mm(line.left)).toBeCloseTo(margin, 0);
		});
	});
});
