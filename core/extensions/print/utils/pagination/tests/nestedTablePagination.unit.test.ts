import type { ArticlePreview, PdfPrintParams } from "@ext/print/types";

jest.mock("../../tocPage/initTocPageContent", () => ({
	initTocPageContent: jest.fn(),
}));
jest.mock("../printTemplateImages", () => ({
	waitForPrintTemplateImages: jest.fn().mockResolvedValue(undefined),
}));

import paginateIntoPages from "@ext/print/utils/paginateIntoPages";

/**
 * A table with another table inside one of its cells.
 *
 * A table is dealt out row by row, and the rows are the table's own: a table in a cell goes with the row that
 * holds it, or, when that row is split across pages, is dealt out by a paginator of its own. Collected by a
 * walk of the whole subtree, the nested rows were taken for the outer table's and moved into it — printed
 * under the outer table's header, in its columns, and past the edge of the page.
 *
 * Layout is what jsdom does not have, and it is not what is in question: the paginator is told how tall each
 * row is and deals rows on that number alone.
 */
describe("A table nested in a cell", () => {
	const PAGE_HEIGHT = 1000;
	const OUTER_ROW = 50;
	const INNER_ROWS = 4;

	const params: PdfPrintParams = { titlePage: false, tocPage: false, titleNumber: false, template: undefined };
	const items: ArticlePreview[] = [];

	beforeEach(() => {
		window.requestAnimationFrame = (cb: FrameRequestCallback) => {
			cb(0);
			return 0;
		};
		(document as unknown as { fonts: { ready: Promise<void> } }).fonts = { ready: Promise.resolve() };
		let now = 0;
		jest.spyOn(performance, "now").mockImplementation(() => {
			now += 5;
			return now;
		});
		jest.spyOn(window, "getComputedStyle").mockReturnValue({
			paddingTop: "0px",
			paddingBottom: "0px",
		} as CSSStyleDeclaration);
		jest.spyOn(console, "log").mockImplementation(() => {});
		Object.defineProperty(HTMLElement.prototype, "clientHeight", { configurable: true, get: () => PAGE_HEIGHT });
	});

	afterEach(() => {
		Reflect.deleteProperty(HTMLElement.prototype, "clientHeight");
		jest.restoreAllMocks();
	});

	const withHeight = <T extends HTMLElement>(node: T, height: number): T => {
		Object.defineProperty(node, "offsetHeight", { value: height, configurable: true });
		return node;
	};

	const table = (rows: HTMLTableRowElement[], height: number): HTMLElement => {
		const wrapper = withHeight(document.createElement("div"), height);
		wrapper.dataset.component = "table";
		const element = withHeight(document.createElement("table"), height);
		const tbody = document.createElement("tbody");
		tbody.append(...rows);
		element.appendChild(tbody);
		wrapper.appendChild(element);
		return wrapper;
	};

	const row = (className: string, height: number, content: string | HTMLElement): HTMLTableRowElement => {
		const element = withHeight(document.createElement("tr"), height);
		element.className = className;
		const cell = document.createElement("td");
		cell.append(content);
		element.appendChild(cell);
		return element;
	};

	/**
	 * An outer table taller than a page, so that it is dealt out row by row; its second row holds a table of four
	 * rows of the given height.
	 */
	const exportWithInnerRows = async (innerRow: number, outerRows: number) => {
		const innerHeight = innerRow * INNER_ROWS;
		const inner = table(
			Array.from({ length: INNER_ROWS }, (_, index) => row("inner", innerRow, `inner ${index}`)),
			innerHeight,
		);
		const rows = Array.from({ length: outerRows }, (_, index) => row("outer", OUTER_ROW, `outer ${index}`));
		const holder = row("outer", innerHeight, inner);
		rows.splice(1, 0, holder);
		const outer = table(rows, outerRows * OUTER_ROW + innerHeight);
		const source = document.createElement("div");
		source.appendChild(outer);

		const pages = document.createElement("div");
		await paginateIntoPages(source, pages, params, { items, title: "Title" });

		const inTableInCell = (element: HTMLElement) => Boolean(element.parentElement?.closest("td"));
		return {
			pages: pages.querySelectorAll(":scope > .page").length,
			inner: [...pages.querySelectorAll<HTMLElement>("tr.inner")].map((element) => ({
				text: element.textContent,
				nested: inTableInCell(element),
			})),
			outerNested: [...pages.querySelectorAll<HTMLElement>("tr.outer")].filter(inTableInCell).length,
		};
	};

	const innerRowsInPlace = Array.from({ length: INNER_ROWS }, (_, index) => ({
		text: `inner ${index}`,
		nested: true,
	}));

	test("keeps its rows inside itself when the row holding it fits the page", async () => {
		// 30 rows of 50 are more than a page, and the 160 of the row with the table fit whichever page it lands on.
		const printed = await exportWithInnerRows(40, 30);

		expect(printed.pages).toBeGreaterThan(1);
		expect(printed.inner).toEqual(innerRowsInPlace);
		expect(printed.outerNested).toBe(0);
	});

	test("keeps its rows inside itself when the row holding it is dealt across pages", async () => {
		// Four rows of 300 are taller than a page: the row that holds them is split, and its table with it.
		const printed = await exportWithInnerRows(300, 2);

		expect(printed.pages).toBeGreaterThan(1);
		expect(printed.inner).toEqual(innerRowsInPlace);
		expect(printed.outerNested).toBe(0);
	});
});
