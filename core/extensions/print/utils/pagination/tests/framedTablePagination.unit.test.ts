/**
 * @jest-environment jsdom
 *
 * What a page of a framed table costs.
 *
 * A table taller than a page is dealt out row by row, and every page gets a copy of the box the table sits in
 * and of its header. The design system's table draws its frame on that box, the scroller, so the frame is
 * drawn on every page too — and a page that booked the header and the rows without it came out two pixels
 * past its edge.
 */

import tableHandler from "@ext/markdown/elements/table/print/tableHandler";
import { NodeDimensions } from "@ext/print/utils/pagination/NodeDimensions";
import PagePaginator from "@ext/print/utils/pagination/PagePaginator";
import Paginator from "@ext/print/utils/pagination/Paginator";
import { createPage } from "@ext/print/utils/pagination/pageElements";

jest.mock("@ext/print/utils/pagination/abort", () => ({
	throwIfAborted: jest.fn(),
}));

const PAGE_HEIGHT = 100;
const ROW_HEIGHT = 20;
const HEAD_HEIGHT = 20;
const FRAME = 1;
const ROWS = 9;

/** jsdom lays nothing out: every node's height is the one its fixture declares. */
Object.defineProperty(HTMLElement.prototype, "offsetHeight", {
	configurable: true,
	get(this: HTMLElement) {
		return Number(this.dataset.h ?? 0);
	},
});

const buildSource = (): HTMLElement => {
	const source = document.createElement("div");
	const rows = Array.from({ length: ROWS }, (_, i) => `<tr data-h="${ROW_HEIGHT}"><td>row ${i}</td></tr>`).join("");
	const height = HEAD_HEIGHT + ROWS * ROW_HEIGHT;
	source.innerHTML = `
		<div data-component="table" data-h="${height + 2 * FRAME}" style="border: ${FRAME}px solid">
			<table data-h="${height}">
				<thead data-h="${HEAD_HEIGHT}"><tr data-h="${HEAD_HEIGHT}"><th>Name</th></tr></thead>
				<tbody>${rows}</tbody>
			</table>
		</div>`;
	return source;
};

const paginate = async () => {
	const source = buildSource();
	document.body.appendChild(source);

	const pages = document.createElement("div");
	const yieldTick = jest.fn().mockResolvedValue(undefined);
	Paginator.controlInfo = {
		signal: undefined,
		progress: { increase: jest.fn(), emit: jest.fn() },
		yieldTick,
	} as never;
	Paginator.paginationInfo = {
		nodeDimension: await NodeDimensions.init(source, yieldTick),
		accumulatedHeight: NodeDimensions.createInitial(),
		printHandlers: { required: [], conditional: [tableHandler.handle] },
	} as never;
	Paginator.printPageInfo = { usablePageHeight: PAGE_HEIGHT, pages } as never;
	jest.spyOn(PagePaginator, "setUsablePageHeight").mockImplementation(() => undefined);

	const paginator = new PagePaginator(source, {
		paginationInfo: Paginator.paginationInfo,
		pages,
		controlInfo: Paginator.controlInfo,
	});
	await paginator.paginateNode(createPage(pages));
	source.remove();

	return [...pages.children].map((page) => page.querySelectorAll("tbody tr").length);
};

describe("A framed table dealt out across pages", () => {
	// Header 20, frame 2: three rows of 20 fit the 100, a fourth would be drawn two pixels past the edge.
	test("books the frame its box draws on every page", async () => {
		const perPage = await paginate();

		expect(perPage).toEqual([3, 3, 3]);
		expect(Math.max(...perPage) * ROW_HEIGHT + HEAD_HEIGHT + 2 * FRAME).toBeLessThanOrEqual(PAGE_HEIGHT);
	});
});
