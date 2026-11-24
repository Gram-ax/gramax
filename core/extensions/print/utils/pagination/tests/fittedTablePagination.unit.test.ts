import type { ArticlePreview, PdfPrintParams } from "@ext/print/types";

jest.mock("@ext/print/utils/tocPage/initTocPageContent", () => ({ initTocPageContent: jest.fn() }));
jest.mock("@ext/print/utils/pagination/printTemplateImages", () => ({
	waitForPrintTemplateImages: jest.fn().mockResolvedValue(undefined),
}));
jest.mock("@ext/markdown/elements/table/print/fitPrintTable", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: jest.fn(),
}));

import paginateIntoPages from "@ext/print/utils/paginateIntoPages";

/**
 * What scaling a wide table does to the page count.
 *
 * The task carried one unexplained observation: with the fit applied an export went from seven pages to
 * one, "content in a single page box, clipped by `overflow: hidden`". Two readings fit that sentence and
 * they call for opposite work — the paginator lost rows into a box that cannot hold them, or the table
 * simply stopped wrapping every value into a column of single letters and the page count dropped because
 * it should.
 *
 * Layout is what jsdom does not have, but layout is not what is in question here: the paginator is told
 * how tall a row is and deals rows into page boxes on that number alone. Stating the heights directly is
 * therefore the whole experiment — a scaled table is one whose rows report a fifth of their height.
 */
describe("A scaled table across pages", () => {
	const PAGE_HEIGHT = 1000;
	const UNSCALED_ROW = 700;
	const SCALED_ROW = 140;
	const ROWS = 10;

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

	const exportWithRowHeight = async (rowHeight: number) => {
		const source = document.createElement("div");
		const wrapper = document.createElement("div");
		wrapper.dataset.component = "table";
		const table = document.createElement("table");
		const tbody = document.createElement("tbody");

		for (let index = 0; index < ROWS; index++) {
			const row = document.createElement("tr");
			const cell = document.createElement("td");
			cell.textContent = `RULE-${index}`;
			row.appendChild(cell);
			tbody.appendChild(row);
			Object.defineProperty(row, "offsetHeight", { value: rowHeight, configurable: true });
		}

		table.appendChild(tbody);
		wrapper.appendChild(table);
		source.appendChild(wrapper);
		for (const node of [wrapper, table])
			Object.defineProperty(node, "offsetHeight", { value: rowHeight * ROWS, configurable: true });

		const pages = document.createElement("div");
		await paginateIntoPages(source, pages, params, { items, title: "Title" });
		const boxes = [...pages.querySelectorAll(".page")];

		return {
			pages: boxes.length,
			rows: pages.querySelectorAll("tbody tr").length,
			perPage: boxes.map((box) => box.querySelectorAll("tbody tr").length),
		};
	};

	it("Keeps every row when the table is scaled down", async () => {
		const scaled = await exportWithRowHeight(SCALED_ROW);

		expect(scaled.rows).toBe(ROWS);
	});

	it("Needs fewer pages, in proportion to the scale", async () => {
		const unscaled = await exportWithRowHeight(UNSCALED_ROW);
		const scaled = await exportWithRowHeight(SCALED_ROW);

		expect(unscaled.pages).toBe(ROWS);
		expect(scaled.pages).toBe(2);
		expect(scaled.rows).toBe(unscaled.rows);
	});

	it("Fills a page up to its height and no further", async () => {
		const scaled = await exportWithRowHeight(SCALED_ROW);

		const tallest = Math.max(...scaled.perPage) * SCALED_ROW;
		expect(tallest).toBeLessThanOrEqual(PAGE_HEIGHT);
		expect(scaled.perPage.reduce((sum, count) => sum + count, 0)).toBe(ROWS);
	});
});
