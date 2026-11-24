import type { ArticlePreview, PdfPrintParams } from "@ext/print/types";

jest.mock("@ext/print/utils/tocPage/initTocPageContent", () => ({
	initTocPageContent: jest.fn(),
}));
jest.mock("@ext/print/utils/pagination/printTemplateImages", () => ({
	waitForPrintTemplateImages: jest.fn().mockResolvedValue(undefined),
}));
jest.mock("@ext/markdown/elements/table/print/fitPrintTable", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: jest.fn(),
}));

import fitPrintTable from "@ext/markdown/elements/table/print/fitPrintTable";
import paginateIntoPages from "@ext/print/utils/paginateIntoPages";

/**
 * The fit has to happen before the page decides whether the table fits, and `Paginator._handleNode` runs the
 * required handlers, then that decision, then the conditional ones. A preparer registered as conditional is
 * therefore unreachable for exactly the table that needs no splitting: `tryFitElement` places it whole and
 * returns before the conditional list is read.
 *
 * That is not a subtlety of the list order — it is invisible in `nodeHandlers.ts`, where the preparer sits
 * right above `tableHandler` and looks correctly placed. So the test drives real pagination over a table
 * short enough to fit, and asserts the fit ran anyway.
 */
describe("Wide-table fit in the print pipeline", () => {
	const params: PdfPrintParams = { titlePage: false, tocPage: false, titleNumber: false, template: undefined };
	const items: ArticlePreview[] = [];

	beforeEach(() => {
		jest.mocked(fitPrintTable).mockClear();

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

		// jsdom reports every box as zero-high, so `usablePageHeight` comes out at half a pixel and nothing
		// ever fits — which is the one branch these tests have to reach. A page tall enough to hold the short
		// table is what makes `tryFitElement` return true and the conditional handlers unreachable.
		Object.defineProperty(HTMLElement.prototype, "clientHeight", { configurable: true, get: () => 1000 });
	});

	afterEach(() => {
		Reflect.deleteProperty(HTMLElement.prototype, "clientHeight");
		jest.restoreAllMocks();
	});

	/** A wrapper the article renderer produces, holding a table of `height` page pixels. */
	const tableSource = (height: number) => {
		const source = document.createElement("div");
		const wrapper = document.createElement("div");
		wrapper.dataset.component = "table";
		const table = document.createElement("table");
		const tbody = document.createElement("tbody");
		const row = document.createElement("tr");
		const cell = document.createElement("td");
		cell.textContent = "rule_id";
		row.appendChild(cell);
		tbody.appendChild(row);
		table.appendChild(tbody);
		wrapper.appendChild(table);
		source.appendChild(wrapper);
		Object.defineProperty(wrapper, "offsetHeight", { value: height, configurable: true });
		return source;
	};

	it("Fits a table short enough to be placed whole", async () => {
		const source = tableSource(40);

		await paginateIntoPages(source, document.createElement("div"), params, { items, title: "Title" });

		expect(jest.mocked(fitPrintTable)).toHaveBeenCalledTimes(1);
	});

	it("Fits a table too tall for the page it lands on", async () => {
		const source = tableSource(4000);

		await paginateIntoPages(source, document.createElement("div"), params, { items, title: "Title" });

		expect(jest.mocked(fitPrintTable)).toHaveBeenCalledTimes(1);
	});

	it("Leaves a block that holds no table alone", async () => {
		const source = document.createElement("div");
		const paragraph = document.createElement("p");
		paragraph.textContent = "Обычный абзац";
		source.appendChild(paragraph);
		Object.defineProperty(paragraph, "offsetHeight", { value: 40, configurable: true });

		await paginateIntoPages(source, document.createElement("div"), params, { items, title: "Title" });

		expect(jest.mocked(fitPrintTable)).not.toHaveBeenCalled();
	});
});

/**
 * Where the fit has to reach.
 *
 * A block that fits is placed whole and never descended into, so a handler that matched the node itself
 * would miss every table that is not a top-level child of the article — which is most of them once tabs,
 * notes and nested tables are counted.
 */
describe("Wide-table fit reaches nested tables", () => {
	const params: PdfPrintParams = { titlePage: false, tocPage: false, titleNumber: false, template: undefined };
	const items: ArticlePreview[] = [];

	beforeEach(() => {
		jest.mocked(fitPrintTable).mockClear();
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
		Object.defineProperty(HTMLElement.prototype, "clientHeight", { configurable: true, get: () => 1000 });
	});

	afterEach(() => {
		Reflect.deleteProperty(HTMLElement.prototype, "clientHeight");
		jest.restoreAllMocks();
	});

	const sourceWith = (html: string, height = 40) => {
		const source = document.createElement("div");
		const block = document.createElement("div");
		block.innerHTML = html;
		source.appendChild(block);
		Object.defineProperty(block, "offsetHeight", { value: height, configurable: true });
		return source;
	};

	const TABLE = "<table><tbody><tr><td>rule_id</td></tr></tbody></table>";

	it("Fits a table wrapped in a block that fits whole", async () => {
		const source = sourceWith(`<div data-component="tabs"><div data-component="table">${TABLE}</div></div>`);

		await paginateIntoPages(source, document.createElement("div"), params, { items, title: "Title" });

		expect(jest.mocked(fitPrintTable)).toHaveBeenCalledTimes(1);
	});

	it("Fits an inner table before the table that holds it", async () => {
		const source = sourceWith(
			`<div data-component="table" id="outer"><table><tbody><tr><td>` +
				`<div data-component="table" id="inner">${TABLE}</div>` +
				`</td></tr></tbody></table></div>`,
		);

		await paginateIntoPages(source, document.createElement("div"), params, { items, title: "Title" });

		const order = jest.mocked(fitPrintTable).mock.calls.map(([node]) => (node as HTMLElement).id);
		expect(order).toEqual(["inner", "outer"]);
	});
});
