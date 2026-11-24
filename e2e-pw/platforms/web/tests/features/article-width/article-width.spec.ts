import { PRINT_CATALOG, PRINT_PREVIEW } from "@utils/budgets";
import { catalogTest } from "@web/fixtures/catalog.fixture";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { expect, type Locator, type Page } from "playwright/test";

const START_URL = "/article-width/article";
const NORMAL = 780;

const OPENING = "Абзац для замера колонки.";
// Long enough to wrap even across the full width, so its lines say where the column ends.
const PARAGRAPH = `${OPENING} ${"Строка за строкой текст заполняет колонку статьи, и по ширине абзаца видна ширина самой колонки. ".repeat(8)}`;

catalogTest.use({
	startUrl: START_URL,
	files: {
		"article-width": {
			".doc-root.yml": "title: Article Width\nsyntax: xml\nsupportedLanguages: []\n",
			"_index.md": '---\ntitle: "Article Width"\n---\n\nКорень каталога.\n',
			"article.md": `---\ntitle: "Статья"\n---\n\n${PARAGRAPH}\n`,
		},
	},
});

const handle = (page: Page) => page.getByRole("separator", { name: "Article width" });
const paragraph = (page: Page) => page.getByText(OPENING);
const articleArea = (page: Page) => page.getByTestId("article-scroll-container");
const articleActions = (page: Page) => articleArea(page).getByRole("button", { name: "Article actions" });
const strip = (page: Page) =>
	handle(page).evaluate((grip) => {
		const line = getComputedStyle(grip, "::after");
		return { opacity: line.opacity, delay: line.transitionDelay, mask: line.maskImage };
	});

const columnWidth = async (page: Page) => Math.round((await paragraph(page).boundingBox()).width);
const columnCentre = async (page: Page) => {
	const box = await paragraph(page).boundingBox();
	return Math.round(box.x + box.width / 2);
};
const freeSpace = async (page: Page) => Number(await handle(page).getAttribute("aria-valuemax"));
const fillsFreeSpace = async (page: Page) => (await columnWidth(page)) === (await freeSpace(page));

// The search field spells out "Search..." under the same condition that makes room for the right navigation,
// so the article has its final place once it shows; measuring earlier catches the column before that shift.
const expectSettledLayout = (page: Page) => expect(page.getByText("Search...", { exact: true })).toBeVisible();

// Hovering first waits the article out: it slides for 300ms whenever the navigation changes its inset.
// The handle reaches above the article's top, so the pointer takes it just above its lower end.
const dragBy = async (page: Page, target: Locator, dx: number) => {
	await target.hover();
	const box = await target.boundingBox();
	const x = box.x + box.width / 2;
	const y = box.y + box.height - 12;
	await page.mouse.move(x, y);
	await page.mouse.down();
	await page.mouse.move(x + dx, y, { steps: 10 });
	await page.mouse.up();
};

const open = async (target: Locator) => {
	await expect(target).toBeVisible();
	await target.click();
};

/** Stops at the paginated preview: `NO_PRINT` (base.fixture) keeps the browser's print dialog shut. */
const exportArticleToPdf = async (page: Page) => {
	await open(articleActions(page));
	await open(page.getByRole("menuitem", { name: /Export/i }));
	await open(page.getByRole("menuitem", { name: /Article to PDF/i }));
	await open(page.getByRole("button", { name: /Open print dialog/i }));
	// The dialog has a Close button of its own; once it is gone the only one left is the finished preview's.
	await expect(page.getByRole("dialog")).toHaveCount(0, { timeout: PRINT_CATALOG });
	await expect(page.getByRole("button", { name: "Close", exact: true })).toBeVisible({ timeout: PRINT_CATALOG });
};

const closePreview = async (page: Page) => {
	await page.getByRole("button", { name: "Close", exact: true }).click();
	await expect(page.getByRole("button", { name: "Close", exact: true })).toHaveCount(0, { timeout: PRINT_PREVIEW });
};

/** Roboto draws Cyrillic «к» and Latin «ĸ» with one glyph, and the PDF's text layer names it by the Latin one. */
const asTyped = (text: string) => text.replace(/ĸ/g, "к");

/** The paragraph's lines as printed: text grouped by baseline, whitespace dropped. */
const printedParagraph = async (page: Page) => {
	const pdf = await page.pdf({ format: "A4", printBackground: true, preferCSSPageSize: true });
	const document = await getDocument({ data: new Uint8Array(pdf) }).promise;
	const whole = PARAGRAPH.replace(/\s/g, "");
	const lines: string[] = [];
	for (let index = 1; index <= document.numPages; index++) {
		const sheet = await document.getPage(index);
		const byBaseline = new Map<number, { str: string; x: number }[]>();
		for (const item of (await sheet.getTextContent()).items) {
			if (!("str" in item) || !item.str.trim()) continue;
			const baseline = Math.round(item.transform[5]);
			byBaseline.set(baseline, [...(byBaseline.get(baseline) ?? []), { str: item.str, x: item.transform[4] }]);
		}
		for (const [, parts] of [...byBaseline.entries()].sort(([a], [b]) => b - a)) {
			const line = asTyped(
				parts
					.sort((a, b) => a.x - b.x)
					.map((part) => part.str)
					.join(""),
			).replace(/\s/g, "");
			if (line.length > 1 && whole.includes(line)) lines.push(line);
		}
	}
	return lines;
};

catalogTest.describe("Article width", () => {
	catalogTest.beforeEach(async ({ sharedPage }) => {
		await sharedPage.setViewportSize({ width: 1920, height: 1080 });
		await expectSettledLayout(sharedPage);
		await expect(paragraph(sharedPage)).toBeVisible();
		await expect.poll(() => columnWidth(sharedPage)).toBe(NORMAL);
	});

	catalogTest(
		"shows a gray strip from the top of the article down to the article actions under the pointer",
		async ({ sharedPage }) => {
			// An earlier test may leave the pointer on the strip.
			await sharedPage.mouse.move(0, 0);
			await expect
				.poll(async () => (await strip(sharedPage)).opacity, {
					message: "strip hides until the pointer comes",
				})
				.toBe("0");

			// Hovering also waits the article's slide out, so the strip is measured where it stays.
			await handle(sharedPage).hover();
			expect((await strip(sharedPage)).delay, "strip lights up on hover at once").toBe("0s");
			await expect.poll(async () => (await strip(sharedPage)).opacity).toBe("1");
			const tooltip = sharedPage.getByRole("tooltip");
			await expect(tooltip.getByText("Drag to change the article width")).toBeVisible();
			await expect(tooltip.getByText("Double-click for full width")).toBeVisible();

			const area = await articleArea(sharedPage).boundingBox();
			const actions = await articleActions(sharedPage).boundingBox();
			const column = await paragraph(sharedPage).boundingBox();
			const grip = await handle(sharedPage).boundingBox();
			const top = { x: grip.x + grip.width / 2, y: area.y + 1 };
			expect(
				Math.abs(top.x - (column.x + column.width + 12)),
				"strip stands 12px right of the column",
			).toBeLessThanOrEqual(1);
			expect(
				await sharedPage.evaluate(
					({ x, y }) => document.elementFromPoint(x, y)?.getAttribute("data-testid"),
					top,
				),
				"strip starts at the top of the article",
			).toBe("article-width-resizer");
			expect(
				Math.abs(grip.y + grip.height - (actions.y + actions.height + 4)),
				"strip ends at the article actions",
			).toBeLessThanOrEqual(2);
			expect((await strip(sharedPage)).mask, "strip fades out at its lower end").toContain("linear-gradient");
			const middle = actions.y + actions.height / 2;
			for (const x of [top.x - 7, top.x + 7]) {
				expect(
					await sharedPage.evaluate(
						({ x, y }) => document.elementFromPoint(x, y)?.getAttribute("data-testid"),
						{ x, y: middle },
					),
					"the pointer finds the strip 7px either side of its line",
				).toBe("article-width-resizer");
			}
		},
	);

	catalogTest("widens the centred column by twice the pointer travel", async ({ sharedPage }) => {
		await handle(sharedPage).hover();
		const centre = await columnCentre(sharedPage);

		await dragBy(sharedPage, handle(sharedPage), 100);

		await expect.poll(() => columnWidth(sharedPage)).toBe(NORMAL + 200);
		expect(Math.abs((await columnCentre(sharedPage)) - centre), "column stays centred").toBeLessThanOrEqual(1);
	});

	catalogTest("never drags the column narrower than normal", async ({ sharedPage }) => {
		await dragBy(sharedPage, handle(sharedPage), -200);

		await expect.poll(() => columnWidth(sharedPage)).toBe(NORMAL);
	});

	catalogTest(
		"fills the free space on double click and restores the normal column on the next",
		async ({ sharedPage }) => {
			const free = await freeSpace(sharedPage);
			expect(free, "the window leaves room to widen").toBeGreaterThan(NORMAL + 200);

			await handle(sharedPage).dblclick();
			await expect.poll(() => fillsFreeSpace(sharedPage)).toBe(true);

			await handle(sharedPage).hover();
			await expect(sharedPage.getByRole("tooltip").getByText("Double-click for normal width")).toBeVisible();

			await handle(sharedPage).dblclick();
			await expect.poll(() => columnWidth(sharedPage)).toBe(NORMAL);
		},
	);

	catalogTest("keeps the chosen width after the app is reopened", async ({ sharedPage, catalogPage }) => {
		await handle(sharedPage).dblclick();
		await expect.poll(() => fillsFreeSpace(sharedPage)).toBe(true);

		await sharedPage.reload();
		await catalogPage.waitForLoad();
		await expectSettledLayout(sharedPage);
		await handle(sharedPage).hover();

		await expect.poll(() => fillsFreeSpace(sharedPage)).toBe(true);
		expect(await sharedPage.evaluate(() => localStorage.getItem("ArticleWidth"))).toBe(
			'{"state":{"width":"full"},"version":0}',
		);
	});

	catalogTest("follows the keyboard", async ({ sharedPage }) => {
		await handle(sharedPage).focus();

		await sharedPage.keyboard.press("ArrowRight");
		await expect.poll(() => columnWidth(sharedPage)).toBe(NORMAL + 40);

		await sharedPage.keyboard.press("End");
		await expect.poll(() => fillsFreeSpace(sharedPage)).toBe(true);

		await sharedPage.keyboard.press("Home");
		await expect.poll(() => columnWidth(sharedPage)).toBe(NORMAL);
	});

	catalogTest("hides the handle when the window leaves no room to widen", async ({ sharedPage }) => {
		await expect(handle(sharedPage)).toBeAttached();

		await sharedPage.setViewportSize({ width: 800, height: 900 });

		await expect(handle(sharedPage)).toHaveCount(0);
	});

	catalogTest("prints the normal column whatever the width on screen", async ({ sharedPage }) => {
		catalogTest.setTimeout(PRINT_CATALOG + PRINT_PREVIEW);

		await exportArticleToPdf(sharedPage);
		const normal = await printedParagraph(sharedPage);
		await closePreview(sharedPage);

		const normalHeight = (await paragraph(sharedPage).boundingBox()).height;
		await handle(sharedPage).dblclick();
		await expect.poll(async () => (await paragraph(sharedPage).boundingBox()).height).toBeLessThan(normalHeight);

		await exportArticleToPdf(sharedPage);
		const wide = await printedParagraph(sharedPage);
		await closePreview(sharedPage);

		// Several lines, or equal lists would say nothing about where the printed column ends.
		expect(normal.length).toBeGreaterThan(3);
		expect(wide).toEqual(normal);
	});
});
