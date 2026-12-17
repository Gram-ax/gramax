import { catalogTest } from "@web/fixtures/catalog.fixture";
import { expect, type Page } from "playwright/test";

/**
 * A wide table in article text, on paper.
 *
 * `PrintColGroup` hands every column a share of `usablePageWidth`, so a printed table is always exactly
 * page-wide — nothing is cut, and nothing is scaled. What eighteen columns get out of a 900px page is about
 * fifty pixels, and `word-break: break-word` on the cells is the legacy alias of `overflow-wrap: anywhere`:
 * it collapses the table's intrinsic width to one character per column, so the table "fits" while a header
 * like `rule_id` prints as four stacked glyphs.
 *
 * The fixture holds two wide tables: a hundred rows that do not fit a page even scaled, so the paginator has to
 * split them, and a single row that is placed whole — the case a `conditional` preparer never reaches.
 *
 * `NO_PRINT` (set for every run in base.fixture) stops the export just before `window.print()`, leaving the
 * paginated pages in the document to be measured — and the close button it renders is the one signal that
 * pagination is over.
 */
catalogTest.use({
	startUrl: "/wide-table/wide",
	dir: new URL(".", import.meta.url),
	isolated: true,
});

catalogTest.setTimeout(240_000);

const printPreview = (page: Page) => page.getByRole("region", { name: "Print preview" });
const closePreviewButton = (page: Page) => printPreview(page).getByRole("button", { name: "Close", exact: true });

const exportCatalogToPdf = async (page: Page) => {
	const open = async (name: RegExp, role: "menuitem" | "button" = "menuitem") => {
		const target = page.getByRole(role, { name });
		await expect(target).toBeVisible({ timeout: 30_000 });
		await target.click();
	};
	await page.getByRole("button", { name: "Share", exact: true }).click();
	const exportPopover = page.getByRole("dialog");
	await exportPopover.getByRole("radio", { name: "Export", exact: true }).click();
	await exportPopover.getByRole("tab", { name: "Catalog", exact: true }).click();
	await exportPopover.getByRole("radio", { name: "PDF", exact: true }).click();
	await open(/^Download PDF$/, "button");
	// `.print-body` появляется в первый же кадр пагинации, а страницы докладываются в него ещё десятки секунд:
	// замер по «видимости» застаёт одну страницу без единой таблицы. Кнопка закрытия рендерится из `handleDone`
	// (PrintView.tsx) — только когда пагинация окончена. Другого сигнала «разложено всё» у экрана под `NO_PRINT` нет.
	await expect(closePreviewButton(page)).toBeVisible({ timeout: 180_000 });
};

/**
 * Every printed table, measured.
 *
 * `brokenCells` is the load-bearing number and it is geometric, not lexical. A cell that had to break inside
 * a word is a cell laid out narrower than its own `min-content` — the width at which every value still
 * breaks only where it has a break. Counting "parts" by a hand-written set of separators would be a second
 * guess at the line-breaking algorithm, and the browser's is the one that matters.
 */
const measureTables = (page: Page) =>
	printPreview(page).evaluate((preview: HTMLElement) => {
		const body = preview.querySelector(".print-body") as HTMLElement;
		return [...body.querySelectorAll<HTMLTableElement>("table")].map((table) => {
			const cells = [...table.querySelectorAll<HTMLElement>("th, td")].filter((cell) =>
				(cell.textContent ?? "").trim(),
			);

			const broken = cells.filter((cell) => {
				const width = cell.getBoundingClientRect().width;
				const wordBreak = cell.style.wordBreak;
				const overflowWrap = cell.style.overflowWrap;
				const cellWidth = cell.style.width;
				cell.style.wordBreak = "normal";
				cell.style.overflowWrap = "normal";
				cell.style.width = "min-content";
				const minContent = cell.getBoundingClientRect().width;
				cell.style.wordBreak = wordBreak;
				cell.style.overflowWrap = overflowWrap;
				cell.style.width = cellWidth;
				// One pixel of slack: sub-pixel rounding, not a broken word.
				return width + 1 < minContent;
			}).length;

			const box = table.closest<HTMLElement>(".page") ?? table.parentElement;
			const tableRect = table.getBoundingClientRect();
			const boxRect = box?.getBoundingClientRect() ?? tableRect;

			return {
				// `rows[0]` и есть первая строка таблицы. `tr:first-child` так не работает: он матчит первую
				// строку в КАЖДОЙ секции — и в `thead`, и в `tbody`, — то есть считает колонки дважды.
				columns: table.rows[0]?.cells.length ?? 0,
				// Строка заголовка печатается обычной первой строкой `tbody` — `Table.tsx` кладёт `firstRow` туда же,
				// куда и данные; `TablePaginator`, разрезая таблицу, уносит её копию в `thead`. В обоих случаях
				// `rows[1]` — первая строка данных, и её первая ячейка называет таблицу.
				firstValue: table.rows[1]?.cells[0]?.textContent?.trim() ?? "",
				zoom: Number.parseFloat(getComputedStyle(table).zoom) || 1,
				brokenCells: broken,
				sticksOutBy: Math.round(Math.max(0, tableRect.right - boxRect.right)),
			};
		});
	});

/**
 * Nothing is clipped when no page box holds more than it can show.
 *
 * Measured on `.page-content` and not on `.page`. Both carry `overflow: hidden`, but `.page` is a flex
 * column whose content child is `flex: 1` — the child clips first and the parent's scroll height never grows,
 * so a page overflowing by thousands of pixels reports a difference of zero on the outer box.
 */
const measurePages = (page: Page) =>
	printPreview(page).evaluate((preview: HTMLElement) => {
		const body = preview.querySelector(".print-body") as HTMLElement;
		const boxes = [...body.querySelectorAll<HTMLElement>(".page")];
		const clipBoxes = boxes.map((box) => box.querySelector<HTMLElement>(".page-content") ?? box);
		return {
			pages: boxes.length,
			clipped: clipBoxes.filter((box) => box.scrollHeight - box.clientHeight > 1).length,
			wideRows: [...body.querySelectorAll("tbody tr")].filter((row) => row.textContent?.includes("RULE-000142"))
				.length,
			shortRows: [...body.querySelectorAll("tbody tr")].filter((row) => row.textContent?.includes("SHORT-000001"))
				.length,
			narrowRows: [...body.querySelectorAll("tbody tr")].filter((row) =>
				row.textContent?.includes("Сколько записей"),
			).length,
		};
	});

// Осколки одной таблицы обязаны быть одной вёрстки. Пагинатор клонирует оболочку и colgroup на каждую
// страницу, и оболочка, оставленная в `min-content`, заставила бы каждый осколок вычислять ширину заново — по
// тем строкам, что ему достались. Одна таблица напечаталась бы разной.
const fragmentWidths = (page: Page) =>
	printPreview(page).evaluate((preview: HTMLElement) => {
		const body = preview.querySelector(".print-body") as HTMLElement;
		const byTable = new Map<string, number[]>();
		for (const table of body.querySelectorAll<HTMLTableElement>("table")) {
			const name = table.rows[1]?.cells[0]?.textContent?.trim() ?? "";
			const widths = byTable.get(name) ?? [];
			widths.push(Math.round(table.getBoundingClientRect().width));
			byTable.set(name, widths);
		}
		return [...byTable].map(([name, widths]) => ({ name, fragments: widths.length, widths: [...new Set(widths)] }));
	});

catalogTest.describe("A wide article table in the PDF export", () => {
	catalogTest.afterEach(async ({ sharedPage }) => {
		// Без условия: кнопка есть, раз экспорт в тесте её дождался. Условный клик молча пропускал закрытие, пока
		// пагинация шла, и тест ждал исчезновения `.print-body`, которое под `NO_PRINT` само не наступает.
		await closePreviewButton(sharedPage).click();
		await expect(printPreview(sharedPage)).toHaveCount(0, { timeout: 30_000 });
	});

	// One export, read every way the tables can come out wrong. Each step checks softly, so the report names
	// every broken one of the same print.
	catalogTest("prints the catalog with its wide and narrow tables", async ({ sharedPage, basePage }) => {
		await basePage.waitForLoad();
		await exportCatalogToPdf(sharedPage);
		const tables = await measureTables(sharedPage);

		await catalogTest.step("Scales the wide table instead of breaking its values apart", async () => {
			const wide = tables.filter((table) => table.columns === 18);
			expect.soft(wide.length).toBeGreaterThan(0);
			for (const table of wide) {
				expect.soft(table.zoom).toBeLessThan(1);
				expect.soft(table.brokenCells).toBe(0);
				expect.soft(table.sticksOutBy).toBe(0);
			}
		});

		await catalogTest.step("Scales a wide table short enough to be placed whole", async () => {
			const short = tables.filter((table) => table.firstValue === "SHORT-000001");
			// Одна строка данных — один осколок: страница положила таблицу целиком, и подгонка всё равно дошла до неё.
			expect.soft(short).toHaveLength(1);
			expect.soft(short[0]?.columns).toBe(18);
			expect.soft(short[0]?.zoom).toBeLessThan(1);
			expect.soft(short[0]?.brokenCells).toBe(0);
		});

		await catalogTest.step("Leaves a table alone when wrapping is still enough", async () => {
			const narrow = tables.filter((table) => table.columns <= 4);
			expect.soft(narrow.length).toBeGreaterThanOrEqual(3);
			for (const table of narrow) {
				expect.soft(table.zoom).toBe(1);
				expect.soft(table.brokenCells).toBe(0);
				expect.soft(table.sticksOutBy).toBe(0);
			}
		});

		await catalogTest.step("Prints one layout for a table split across pages", async () => {
			const fragments = await fragmentWidths(sharedPage);
			// Шесть строк в масштабе 0.41 умещались на одной странице, и проверять было нечего: сто строк режутся.
			const wide = fragments.find((group) => group.name === "RULE-000142");
			expect.soft(wide?.fragments).toBeGreaterThanOrEqual(2);
			for (const group of fragments) expect.soft(group.widths).toHaveLength(1);
		});

		await catalogTest.step("Loses no row and clips no page", async () => {
			const pages = await measurePages(sharedPage);
			expect.soft(pages.clipped).toBe(0);
			expect.soft(pages.pages).toBeGreaterThan(0);
			expect.soft(pages.wideRows).toBe(100);
			expect.soft(pages.shortRows).toBe(1);
			// Четыре в статье с широкими таблицами плюс одна в статье без них — экспорт идёт по всему каталогу.
			expect.soft(pages.narrowRows).toBe(5);
		});
	});
});
