/**
 * @jest-environment jsdom
 *
 * Where the content that opens a run is counted.
 *
 * A block, a section, a card — each of them opens with something that is drawn once and does not repeat:
 * the document header, a section head, the head of an operation. That content is taken out of the way while
 * the items are dealt out and put back into the first copy of the chrome at the end, so the page it lands on
 * is filled against a height it does not have yet and the run reserves it in advance.
 *
 * The page it lands on is not always the page it was reserved on: when nothing at all fits the page the run
 * opens on, that copy of the chrome is empty, moves to the next page and takes the opening content with it.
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
const HEAD_HEIGHT = 40;

/** jsdom lays nothing out: every node's height is the one its fixture declares. */
Object.defineProperty(HTMLElement.prototype, "offsetHeight", {
	configurable: true,
	get(this: HTMLElement) {
		return Number(this.dataset.h ?? 0);
	},
});

/**
 * A paragraph that leaves the block too little of the first page to place anything, and the block itself:
 * a head beside the shell that holds the items, which is the shape of every run the viewer is split into.
 */
const buildSource = (items: number): HTMLElement => {
	const source = document.createElement("div");
	source.innerHTML = `
		<p data-h="80">занимает первую страницу</p>
		<div data-testid="open-api" data-h="400">
			<openapi-doc data-h="400">
				<header data-h="${HEAD_HEIGHT}">Pets API</header>
				<main class="page" data-h="360" style="display:flex;flex-direction:column">
					${Array.from({ length: items }, (_, i) => `<div class="op-card" data-h="${ITEM_HEIGHT}">item ${i}</div>`).join("")}
				</main>
			</openapi-doc>
		</div>`;
	return source;
};

const paginate = async (items: number) => {
	const source = buildSource(items);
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

	return [...pages.children].map((page) => ({
		head: page.querySelectorAll("header").length,
		items: page.querySelectorAll(".op-card").length,
	}));
};

describe("The content a run opens with is counted on the page it is drawn on", () => {
	// The head lands on the second page, where 40 of the 100 are its own: two items fit under it, and a third
	// would be drawn past the edge of the sheet.
	test("a head carried onto the next page takes its height off that page", async () => {
		expect(await paginate(4)).toEqual([
			{ head: 0, items: 0 },
			{ head: 1, items: 2 },
			{ head: 0, items: 2 },
		]);
	});

	test("no item is lost to the reservation", async () => {
		const perPage = await paginate(7);

		expect(perPage.reduce((sum, page) => sum + page.items, 0)).toBe(7);
	});
});
