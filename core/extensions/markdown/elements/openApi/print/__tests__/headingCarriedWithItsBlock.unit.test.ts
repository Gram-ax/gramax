/**
 * @jest-environment jsdom
 *
 * A heading that goes to the next page with the block under it.
 *
 * A heading is never left alone at the bottom of a page: when what follows it does not fit, the heading is
 * taken off the page and put at the top of the next one, and the follower is dealt in under it. The viewer's
 * columns hold their children a gap apart, and the follower is often a run of its own — a response, a body —
 * that puts itself on the page without asking the column to fit it. Nothing booked the gap between the two,
 * and the page came out that much taller than its budget.
 */

import headingHandler from "@ext/markdown/elements/heading/print/headingHandler";
import openApiHandler from "@ext/markdown/elements/openApi/print/openApiHandler";
import { NodeDimensions } from "@ext/print/utils/pagination/NodeDimensions";
import PagePaginator from "@ext/print/utils/pagination/PagePaginator";
import Paginator from "@ext/print/utils/pagination/Paginator";
import { createPage } from "@ext/print/utils/pagination/pageElements";

jest.mock("@ext/print/utils/pagination/abort", () => ({
	throwIfAborted: jest.fn(),
}));

const PAGE_HEIGHT = 100;
const GAP = 10;
const FILLER_HEIGHT = 50;
const HEADING_HEIGHT = 20;
const ITEM_HEIGHT = 40;

/** jsdom lays nothing out: every node's height is the one its fixture declares. */
Object.defineProperty(HTMLElement.prototype, "offsetHeight", {
	configurable: true,
	get(this: HTMLElement) {
		return Number(this.dataset.h ?? 0);
	},
});

const buildSource = (): HTMLElement => {
	const source = document.createElement("div");
	source.innerHTML = `
		<div data-testid="open-api" data-h="400">
			<openapi-doc data-h="400">
				<main class="page" data-h="400" style="display:flex;flex-direction:column;row-gap:${GAP}px">
					<div class="filler" data-h="${FILLER_HEIGHT}">Операция выше</div>
					<h4 class="subhead" data-h="${HEADING_HEIGHT}">Responses</h4>
					<section class="response-content" data-h="${2 * ITEM_HEIGHT + 200}">
						<div class="item" data-h="${ITEM_HEIGHT}">200</div>
						<div class="item" data-h="${ITEM_HEIGHT}">404</div>
					</section>
				</main>
			</openapi-doc>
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
		printHandlers: { required: [headingHandler.handle], conditional: [openApiHandler.handle] },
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

	return [...pages.children].map((page) => ({
		filler: page.querySelectorAll(".filler").length,
		heading: page.querySelectorAll(".subhead").length,
		items: page.querySelectorAll(".item").length,
	}));
};

describe("A heading carried onto the next page with its block", () => {
	// On the second page the heading takes 20 and the gap under it 10: one item of 40 fits the 100, a second
	// would end at 110.
	test("is held a gap apart from the block, and the page is booked for it", async () => {
		expect(await paginate()).toEqual([
			{ filler: 1, heading: 0, items: 0 },
			{ filler: 0, heading: 1, items: 1 },
			{ filler: 0, heading: 0, items: 1 },
		]);
	});
});
