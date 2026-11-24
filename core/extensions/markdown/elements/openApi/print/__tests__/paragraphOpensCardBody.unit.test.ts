/**
 * @jest-environment jsdom
 *
 * A paragraph that opens an operation's body, on a page the rest of the article has nearly filled.
 *
 * A paragraph that does not fit what is left of a page moves to the next one — unless nothing precedes it on
 * this page, where moving would only leave an empty page behind. It asks the paginators above it whether they
 * hold anything yet. A card's copy of its chrome joins the page only when the card is dealt out, so the card
 * answered "empty" while the page above it was full, and the paragraph was forced onto a page it did not fit.
 */

import openApiHandler from "@ext/markdown/elements/openApi/print/openApiHandler";
import paragraphHandler from "@ext/markdown/elements/paragraph/print/paragraphHandler";
import { NodeDimensions } from "@ext/print/utils/pagination/NodeDimensions";
import PagePaginator from "@ext/print/utils/pagination/PagePaginator";
import Paginator from "@ext/print/utils/pagination/Paginator";
import { createPage } from "@ext/print/utils/pagination/pageElements";

jest.mock("@ext/print/utils/pagination/abort", () => ({
	throwIfAborted: jest.fn(),
}));

const PAGE_HEIGHT = 100;
const FILLER_HEIGHT = 60;
const HEAD_HEIGHT = 20;
const LINE_HEIGHT = 30;

/** jsdom lays nothing out: every node's height is the one its fixture declares. */
Object.defineProperty(HTMLElement.prototype, "offsetHeight", {
	configurable: true,
	get(this: HTMLElement) {
		return Number(this.dataset.h ?? 0);
	},
});

/** One line of glyphs, whatever the fragment — the paragraph below has a single line. */
Range.prototype.getBoundingClientRect = function (this: Range) {
	return { height: this.endOffset > this.startOffset ? LINE_HEIGHT - 10 : 0 } as DOMRect;
};

const buildSource = (): HTMLElement => {
	const source = document.createElement("div");
	source.innerHTML = `
		<div class="filler" data-h="${FILLER_HEIGHT}">Статья над блоком</div>
		<div data-testid="open-api" data-h="400">
			<openapi-doc data-h="400">
				<main class="page" data-h="400">
					<article class="op-card" data-h="${HEAD_HEIGHT + LINE_HEIGHT}">
						<div class="op-head" data-h="${HEAD_HEIGHT}">GET /pets</div>
						<div data-h="${LINE_HEIGHT}">
							<div class="op-body" data-h="${LINE_HEIGHT}">
								<p class="op-auth" data-h="${LINE_HEIGHT}" style="line-height:${LINE_HEIGHT}px">Авторизация: Bearer-токен</p>
							</div>
						</div>
					</article>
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
		printHandlers: { required: [], conditional: [openApiHandler.handle, paragraphHandler.handle] },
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
		head: page.querySelectorAll(".op-head").length,
		paragraph: page.querySelectorAll(".op-auth").length,
	}));
};

describe("A paragraph opening an operation's body", () => {
	// 60 of the 100 are the article, 20 the card's head: the 30 of the paragraph do not fit, and the head goes
	// with it rather than staying behind alone.
	test("moves to the next page with its card when the page above is full", async () => {
		expect(await paginate()).toEqual([
			{ filler: 1, head: 0, paragraph: 0 },
			{ filler: 0, head: 1, paragraph: 1 },
		]);
	});
});
