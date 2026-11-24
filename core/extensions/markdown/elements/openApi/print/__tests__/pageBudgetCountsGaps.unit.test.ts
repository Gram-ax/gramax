/**
 * @jest-environment jsdom
 *
 * What a page of the block is allowed to hold.
 *
 * The other paginator tests hand the paginator a model of heights and ask what it does with it; this one
 * runs the real `NodeDimensions` and stubs only what jsdom has no layout for — the height of a node. The
 * defect it holds shut is invisible to a model: the viewer flows its children out of flex columns, and the
 * space such a column puts between two children is neither a margin nor a padding, so nothing measured it
 * and every page took its gaps on top of a budget that assumed none.
 */

import openApiHandler from "@ext/markdown/elements/openApi/print/openApiHandler";
import { NodeDimensions } from "@ext/print/utils/pagination/NodeDimensions";
import PagePaginator from "@ext/print/utils/pagination/PagePaginator";
import Paginator from "@ext/print/utils/pagination/Paginator";
import { createPage } from "@ext/print/utils/pagination/pageElements";

jest.mock("@ext/print/utils/pagination/abort", () => ({
	throwIfAborted: jest.fn(),
}));

const PAGE_HEIGHT = 100;
const ITEM_HEIGHT = 30;

/** jsdom lays nothing out: every node's height is the one its fixture declares. */
Object.defineProperty(HTMLElement.prototype, "offsetHeight", {
	configurable: true,
	get(this: HTMLElement) {
		return Number(this.dataset.h ?? 0);
	},
});

/**
 * The block as the viewer draws it, cut down to what pagination reads: the page shell holds the items, and
 * the block is taller than a page, so it reaches the handler instead of being placed whole.
 */
const buildBlock = (items: number, gap: number, pad: number): HTMLElement => {
	const block = document.createElement("div");
	block.dataset.testid = "open-api";
	block.dataset.h = "400";
	block.innerHTML = `
		<div class="openapi-block" data-h="400" style="padding-top:${pad}px;padding-bottom:${pad}px">
			<openapi-doc data-h="400">
				<main class="page" data-h="400" style="display:flex;flex-direction:column;row-gap:${gap}px">
					${Array.from({ length: items }, (_, i) => `<div class="op-card" data-h="${ITEM_HEIGHT}">item ${i}</div>`).join("")}
				</main>
			</openapi-doc>
		</div>`;
	return block;
};

const paginate = async (items: number, gap: number, pad = 0) => {
	const source = document.createElement("div");
	source.appendChild(buildBlock(items, gap, pad));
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
		printHandlers: { required: [], conditional: [openApiHandler.handle] },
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

	return [...pages.children].map((page) => page.querySelectorAll(".op-card").length);
};

describe("A page of the block is measured with the gaps it will draw", () => {
	// 30 + 10 + 30 leaves 30 of the page, and a third item needs 40 of it: the gap is the difference between
	// a page that holds two items and one that holds three and prints the third over its own footer.
	test("a gapped column fills a page to the height it will have", async () => {
		expect(await paginate(4, 10)).toEqual([2, 2]);
	});

	test("a column without a gap fills the page to the last pixel", async () => {
		expect(await paginate(4, 0)).toEqual([3, 1]);
	});

	// The block sits in a padded box of its own — 12px top and bottom around the viewer. Those 24 are drawn
	// on the page as surely as an item is, so a page that budgeted for none holds three items and prints the
	// third past its own edge.
	test("the padding of the box around the viewer is part of the page", async () => {
		expect(await paginate(4, 0, 12)).toEqual([2, 2]);
	});

	test("no item is lost to the reservation", async () => {
		const perPage = await paginate(7, 10);

		expect(perPage.reduce((sum, count) => sum + count, 0)).toBe(7);
	});
});
