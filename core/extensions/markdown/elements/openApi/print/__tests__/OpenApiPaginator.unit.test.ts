/** biome-ignore-all lint/suspicious/noExplicitAny: test mocks */
import OpenApiPaginator from "@ext/markdown/elements/openApi/print/OpenApiPaginator";
import openApiHandler, { openApiPrepareHandler } from "@ext/markdown/elements/openApi/print/openApiHandler";
import tableHandler from "@ext/markdown/elements/table/print/tableHandler";
import type { NodeDimensions } from "@ext/print/utils/pagination/NodeDimensions";
import PagePaginator from "@ext/print/utils/pagination/PagePaginator";
import Paginator from "@ext/print/utils/pagination/Paginator";
import { createPage } from "@ext/print/utils/pagination/pageElements";

jest.mock("@ext/print/utils/pagination/abort", () => ({
	throwIfAborted: jest.fn(),
}));

/**
 * One block as the viewer actually renders it: page shell, header, `.doc-body`, one tag section holding an
 * `.operation-stack` of cards, and the schemas section beside it.
 *
 * Written from the React markup, not from the web components it replaced. The fixture this one supersedes
 * used `<api-section>` and `<api-models>`; those tags no longer exist, so it passed while the real document
 * could not be paginated at all.
 */
const buildBlock = (operations: number): HTMLElement => {
	const block = document.createElement("div");
	block.dataset.testid = "open-api";
	block.innerHTML = `
		<openapi-doc>
			<main class="page">
				<header class="doc-header"><h2>Posts</h2></header>
				<h3 class="operations-title">Operations</h3>
				<div class="doc-body">
					<div class="api-section" data-index="0">
						<div class="section-heading"><div><button><h4 class="section-name">Posts</h4></button></div></div>
						<div class="section-body"><div class="operation-stack">
							${Array.from({ length: operations }, (_, i) => `<article class="op-card" data-index="${i}">op ${i}</article>`).join("")}
						</div></div>
					</div>
					<div class="models-section"><div class="models-body"><div class="models-stack"><article class="model-card">Schemas</article></div></div></div>
				</div>
			</main>
		</openapi-doc>`;
	return block;
};

/** An operation card is 40 of the 100 usable units; the block as a whole is far past a page on its own. */
const ITEM_HEIGHT = 40;
const heightOf = (node: HTMLElement): number =>
	(node as HTMLElement).classList?.contains("op-card") ? ITEM_HEIGHT : 400;

describe("OpenApiPaginator", () => {
	beforeEach(() => {
		const dimensions = {
			get: jest.fn((node: HTMLElement) => ({
				height: heightOf(node),
				marginTop: 0,
				marginBottom: 0,
				paddingH: 0,
			})),
			canUpdateAccumulatedHeight: jest.fn(
				(node: HTMLElement, height: number) =>
					Paginator.paginationInfo.accumulatedHeight.height + heightOf(node) <= height,
			),
			updateAccumulatedHeightNode: jest.fn((node: HTMLElement) => ({
				height: Paginator.paginationInfo.accumulatedHeight.height + heightOf(node),
				marginBottom: 0,
			})),
			updateAccumulatedHeightDim: jest.fn(() => Paginator.paginationInfo.accumulatedHeight),
			remeasure: jest.fn().mockResolvedValue(undefined),
		} as unknown as jest.Mocked<NodeDimensions>;

		Paginator.controlInfo = {
			signal: undefined,
			progress: { increase: jest.fn(), emit: jest.fn() },
			yieldTick: jest.fn().mockResolvedValue(undefined),
		} as any;
		Paginator.paginationInfo = {
			nodeDimension: dimensions,
			accumulatedHeight: { height: 0, marginBottom: 0 },
			printHandlers: { required: [], conditional: [openApiHandler.handle] },
		} as any;
		Paginator.printPageInfo = { usablePageHeight: 100, pages: document.createElement("div") } as any;
	});

	const paginate = async (operations: number) => {
		const source = document.createElement("div");
		source.appendChild(buildBlock(operations));
		const pages = document.createElement("div");
		jest.spyOn(PagePaginator, "setUsablePageHeight").mockImplementation(() => undefined);

		const paginator = new PagePaginator(source, {
			paginationInfo: Paginator.paginationInfo,
			pages,
			controlInfo: Paginator.controlInfo,
		});
		const firstPage = createPage(pages);
		await paginator.paginateNode(firstPage);
		return pages;
	};

	test("recognizes the block by the page shell the viewer renders", () => {
		expect(OpenApiPaginator.contentHost(buildBlock(1))).not.toBeNull();
		expect(OpenApiPaginator.contentHost(document.createElement("div"))).toBeNull();
	});

	test("keeps every operation when the block is taller than one page", async () => {
		const pages = await paginate(6);

		expect(pages.querySelectorAll(".op-card")).toHaveLength(6);
	});

	test("spreads the operations over as many pages as they need", async () => {
		const pages = await paginate(6);
		const holders = new Set(
			[...pages.querySelectorAll(".op-card")].map((op) => [...pages.children].find((page) => page.contains(op))),
		);

		expect(holders.size).toBeGreaterThan(1);
	});

	test("repeats the page shell on every page it spills onto", async () => {
		const pages = await paginate(6);
		const shells = pages.querySelectorAll("openapi-doc");

		expect(shells.length).toBeGreaterThan(1);
		[...shells].slice(1).forEach((shell) => expect(shell.hasAttribute("data-static")).toBe(true));
	});

	test("writes the document intro once, on the page the block opens on", async () => {
		const pages = await paginate(6);

		expect(pages.querySelectorAll(".doc-header")).toHaveLength(1);
		expect(pages.querySelectorAll(".operations-title")).toHaveLength(1);
		expect(pages.querySelectorAll(".section-name")).toHaveLength(1);
	});
});

/**
 * The budget half of pagination, with dimensions that actually accumulate.
 *
 * The suite above mocks `updateAccumulatedHeightDim` as a no-op, so it measures where nodes land but never
 * whether the page had room for them. That is exactly where the first page differed from its continuations:
 * the intro is put back only after the items have been dealt out, so its height was never in the budget.
 */
describe("OpenApiPaginator: budget of the page the block opens on", () => {
	const INTRO_HEIGHT = 30;
	const OPERATION_HEIGHT = 40;
	const PAGE_HEIGHT = 100;

	const measure = (node: HTMLElement): number => {
		if (node.classList?.contains("op-card")) return OPERATION_HEIGHT;
		if (node.classList?.contains("doc-header") || node.classList?.contains("operations-title")) return INTRO_HEIGHT;
		// Anything that holds the cards has to overflow a page on its own, or the paginator places it whole
		// and the conditional OpenAPI handler -- the code under test -- is never reached. That is every box
		// between the block and the cards: a container that fits keeps its contents together and nothing is
		// ever dealt out one at a time.
		const holdsTheCards = [
			"doc-body",
			"api-section",
			"section-body",
			"operation-stack",
			"models-section",
			"models-body",
			"models-stack",
		];
		if (
			node.dataset.testid === "open-api" ||
			node.tagName === "OPENAPI-DOC" ||
			holdsTheCards.some((name) => node.classList?.contains(name))
		)
			return PAGE_HEIGHT * 4;
		return 0;
	};

	beforeEach(() => {
		const dimensions = {
			get: jest.fn((node: HTMLElement) => ({
				height: measure(node),
				marginTop: 0,
				marginBottom: 0,
				paddingH: 0,
			})),
			canUpdateAccumulatedHeight: jest.fn(
				(node: HTMLElement, height: number) =>
					Paginator.paginationInfo.accumulatedHeight.height + measure(node) <= height,
			),
			updateAccumulatedHeightNode: jest.fn((node: HTMLElement) => ({
				height: Paginator.paginationInfo.accumulatedHeight.height + measure(node),
				marginBottom: 0,
			})),
			// Unlike the suite above this one really accumulates -- otherwise reserving anything is invisible.
			updateAccumulatedHeightDim: jest.fn((dimension: { height: number }) => ({
				height: Paginator.paginationInfo.accumulatedHeight.height + dimension.height,
				marginBottom: 0,
			})),
			remeasure: jest.fn().mockResolvedValue(undefined),
		} as unknown as jest.Mocked<NodeDimensions>;

		Paginator.controlInfo = {
			signal: undefined,
			progress: { increase: jest.fn(), emit: jest.fn() },
			yieldTick: jest.fn().mockResolvedValue(undefined),
		} as any;
		Paginator.paginationInfo = {
			nodeDimension: dimensions,
			accumulatedHeight: { height: 0, marginBottom: 0 },
			printHandlers: { required: [], conditional: [openApiHandler.handle] },
		} as any;
		Paginator.printPageInfo = { usablePageHeight: PAGE_HEIGHT, pages: document.createElement("div") } as any;
	});

	test("counts the intro against the first page before dealing operations onto it", async () => {
		const source = document.createElement("div");
		source.appendChild(buildBlock(4));
		const pages = document.createElement("div");
		jest.spyOn(PagePaginator, "setUsablePageHeight").mockImplementation(() => undefined);
		const paginator = new PagePaginator(source, {
			paginationInfo: Paginator.paginationInfo,
			pages,
			controlInfo: Paginator.controlInfo,
		});
		await paginator.paginateNode(createPage(pages));

		// Intro is 60 of the 100 usable units, so exactly one 40-unit card fits beside it. Without reserving
		// it the page took two cards and then had the intro prepended on top -- 140 units on a 100-unit page.
		const firstPage = pages.children[0];
		expect(firstPage.querySelectorAll(".op-card")).toHaveLength(1);
		expect(firstPage.querySelectorAll(".doc-header")).toHaveLength(1);
		expect(pages.querySelectorAll(".op-card")).toHaveLength(4);
	});
});

/**
 * The other half of what a block is made of, and the half that used to be lost whole: a description is one
 * container of Markdown, routinely taller than a page. Written from the React markup — the document's sits in
 * `.doc-info` inside the header, a tag's in `.section-heading` beside the trigger that opens the section.
 */
describe("OpenApiPaginator: descriptions taller than a page", () => {
	const LINE_HEIGHT = 40;
	const PAGE_HEIGHT = 100;
	const LINES = 5;

	const lines = (mark: string) =>
		Array.from({ length: LINES }, (_, i) => `<p class="line">${mark} ${i}</p>`).join("");

	const buildBlock = (): HTMLElement => {
		const block = document.createElement("div");
		block.dataset.testid = "open-api";
		block.innerHTML = `
			<openapi-doc>
				<main class="page">
					<header class="doc-header">
						<div class="doc-info">
							<div class="title-row"><h2>Posts</h2></div>
							<div class="description markdown">${lines("doc")}</div>
						</div>
					</header>
					<div class="doc-body">
						<div class="api-section">
							<div class="section-heading">
								<div><button><h4 class="section-name">Posts</h4></button></div>
								<div class="section-description markdown">${lines("tag")}</div>
							</div>
							<div class="section-body"><div class="operation-stack"><article class="op-card">op</article></div></div>
						</div>
					</div>
				</main>
			</openapi-doc>`;
		return block;
	};

	// A paragraph is 40 of the 100 usable units; every box that holds them has to overflow a page on its own,
	// or it is placed whole and the container never gets dealt out.
	const holdsContent = [
		"doc-header",
		"doc-info",
		"description",
		"doc-body",
		"api-section",
		"section-heading",
		"section-description",
		"section-body",
	];
	const measure = (node: HTMLElement): number => {
		if (node.classList?.contains("line")) return LINE_HEIGHT;
		if (node.dataset.testid === "open-api" || node.tagName === "OPENAPI-DOC") return PAGE_HEIGHT * 4;
		return holdsContent.some((name) => node.classList?.contains(name)) ? PAGE_HEIGHT * 4 : 0;
	};

	beforeEach(() => {
		const dimensions = {
			get: jest.fn((node: HTMLElement) => ({
				height: measure(node),
				marginTop: 0,
				marginBottom: 0,
				paddingH: 0,
			})),
			canUpdateAccumulatedHeight: jest.fn(
				(node: HTMLElement, height: number) =>
					Paginator.paginationInfo.accumulatedHeight.height + measure(node) <= height,
			),
			updateAccumulatedHeightNode: jest.fn((node: HTMLElement) => ({
				height: Paginator.paginationInfo.accumulatedHeight.height + measure(node),
				marginBottom: 0,
			})),
			updateAccumulatedHeightDim: jest.fn((dimension: { height: number }) => ({
				height: Paginator.paginationInfo.accumulatedHeight.height + dimension.height,
				marginBottom: 0,
			})),
			remeasure: jest.fn().mockResolvedValue(undefined),
		} as unknown as jest.Mocked<NodeDimensions>;

		Paginator.controlInfo = {
			signal: undefined,
			progress: { increase: jest.fn(), emit: jest.fn() },
			yieldTick: jest.fn().mockResolvedValue(undefined),
		} as any;
		Paginator.paginationInfo = {
			nodeDimension: dimensions,
			accumulatedHeight: { height: 0, marginBottom: 0 },
			printHandlers: { required: [], conditional: [openApiHandler.handle] },
		} as any;
		Paginator.printPageInfo = { usablePageHeight: PAGE_HEIGHT, pages: document.createElement("div") } as any;
	});

	const paginate = async () => {
		const source = document.createElement("div");
		source.appendChild(buildBlock());
		const pages = document.createElement("div");
		jest.spyOn(PagePaginator, "setUsablePageHeight").mockImplementation(() => undefined);
		const paginator = new PagePaginator(source, {
			paginationInfo: Paginator.paginationInfo,
			pages,
			controlInfo: Paginator.controlInfo,
		});
		await paginator.paginateNode(createPage(pages));
		return pages;
	};

	test("flows both descriptions across pages and keeps every line of them", async () => {
		const pages = await paginate();
		const spread = (selector: string) => [...pages.children].filter((page) => page.querySelector(selector)).length;

		expect(pages.querySelectorAll(".line")).toHaveLength(LINES * 2);
		expect(spread(".description")).toBeGreaterThan(1);
		expect(spread(".section-description")).toBeGreaterThan(1);
	});
});

/**
 * A card goes to paper open now, and a body is routinely taller than a page: a long description, the
 * parameters, the responses with their schemas. Whole, such a card was placed as one node and everything past
 * the page's edge was cut off under `overflow: hidden`. The kit's disclosure keeps an unnamed wrapper between
 * the card and its body; the export walks it as part of the chain from the card down to the body, and from
 * then on the card is a container whose body flows the way a section's stack of cards does.
 */
describe("OpenApiPaginator: a card taller than a page", () => {
	const LINE_HEIGHT = 40;
	const PAGE_HEIGHT = 100;
	const LINES = 5;

	const buildBlock = (): HTMLElement => {
		const block = document.createElement("div");
		block.dataset.testid = "open-api";
		block.innerHTML = `
			<openapi-doc>
				<main class="page">
					<header class="doc-header"><h2>Posts</h2></header>
					<div class="doc-body">
						<div class="api-section">
							<div class="section-heading"><div><button><h4 class="section-name">Posts</h4></button></div></div>
							<div class="section-body"><div class="operation-stack">
								<article class="op-card" id="op-listPets">
									<div class="op-head">GET /pets</div>
									<div class="!animate-none" data-state="open">
										<div class="op-body">
											${Array.from({ length: LINES }, (_, i) => `<p class="line">line ${i}</p>`).join("")}
										</div>
									</div>
								</article>
							</div></div>
						</div>
					</div>
				</main>
			</openapi-doc>`;
		return block;
	};

	// A paragraph is 40 of the 100 usable units and the head 10; every box around the lines overflows a page
	// on its own, or it is placed whole and never dealt out.
	const measure = (node: HTMLElement): number => {
		if (node.classList?.contains("line")) return LINE_HEIGHT;
		if (node.classList?.contains("op-head")) return 10;
		return PAGE_HEIGHT * 4;
	};

	beforeEach(() => {
		const dimensions = {
			get: jest.fn((node: HTMLElement) => ({
				height: measure(node),
				marginTop: 0,
				marginBottom: 0,
				paddingH: 0,
			})),
			canUpdateAccumulatedHeight: jest.fn(
				(node: HTMLElement, height: number) =>
					Paginator.paginationInfo.accumulatedHeight.height + measure(node) <= height,
			),
			updateAccumulatedHeightNode: jest.fn((node: HTMLElement) => ({
				height: Paginator.paginationInfo.accumulatedHeight.height + measure(node),
				marginBottom: 0,
			})),
			updateAccumulatedHeightDim: jest.fn((dimension: { height: number }) => ({
				height: Paginator.paginationInfo.accumulatedHeight.height + dimension.height,
				marginBottom: 0,
			})),
			remeasure: jest.fn().mockResolvedValue(undefined),
		} as unknown as jest.Mocked<NodeDimensions>;

		Paginator.controlInfo = {
			signal: undefined,
			progress: { increase: jest.fn(), emit: jest.fn() },
			yieldTick: jest.fn().mockResolvedValue(undefined),
		} as any;
		Paginator.paginationInfo = {
			nodeDimension: dimensions,
			accumulatedHeight: { height: 0, marginBottom: 0 },
			printHandlers: { required: [], conditional: [openApiHandler.handle] },
		} as any;
		Paginator.printPageInfo = { usablePageHeight: PAGE_HEIGHT, pages: document.createElement("div") } as any;
	});

	const paginate = async () => {
		const source = document.createElement("div");
		source.appendChild(buildBlock());
		const pages = document.createElement("div");
		jest.spyOn(PagePaginator, "setUsablePageHeight").mockImplementation(() => undefined);
		const paginator = new PagePaginator(source, {
			paginationInfo: Paginator.paginationInfo,
			pages,
			controlInfo: Paginator.controlInfo,
		});
		await paginator.paginateNode(createPage(pages));
		return pages;
	};

	test("deals the body out over pages and keeps every line of it", async () => {
		const pages = await paginate();
		const spread = (selector: string) => [...pages.children].filter((page) => page.querySelector(selector)).length;

		expect(pages.querySelectorAll(".line")).toHaveLength(LINES);
		expect(spread(".op-card")).toBeGreaterThan(1);
		// The head opens the card once; the copies that carry the body on are body alone.
		expect(pages.querySelectorAll(".op-head")).toHaveLength(1);
		// The copy the run opens with is the card the anchor points at; a continuation carries no id.
		expect(pages.querySelectorAll("#op-listPets")).toHaveLength(1);
	});
});

/**
 * The header carries one table of its own — the server's variables — and a spec may declare as many of them
 * as it likes. Until the boxes around it were named and the table itself marked for the article's own table
 * paginator, the whole block was placed whole and every row past the page boundary was cut.
 */
describe("OpenApiPaginator: the server block's table", () => {
	const ROW_HEIGHT = 40;
	const PAGE_HEIGHT = 100;
	const ROWS = 6;

	const buildBlock = (): HTMLElement => {
		const block = document.createElement("div");
		block.dataset.testid = "open-api";
		block.innerHTML = `
			<openapi-doc>
				<main class="page">
					<header class="doc-header">
						<div class="server-block">
							<div class="server-body">
								<div class="viewer-table">
									<div>
										<table>
											<thead><tr><th>Variable</th></tr></thead>
											<tbody>
												${Array.from({ length: ROWS }, (_, i) => `<tr class="row"><td>var ${i}</td></tr>`).join("")}
											</tbody>
										</table>
									</div>
								</div>
							</div>
						</div>
					</header>
				</main>
			</openapi-doc>`;
		return block;
	};

	const holdsRows = ["doc-header", "server-block", "server-body", "viewer-table"];
	const measure = (node: HTMLElement): number => {
		if (node.classList?.contains("row")) return ROW_HEIGHT;
		if (node.dataset?.testid === "open-api" || node.tagName === "OPENAPI-DOC") return PAGE_HEIGHT * 4;
		if (node.tagName === "DIV" && node.dataset?.component === "table") return PAGE_HEIGHT * 4;
		return holdsRows.some((name) => node.classList?.contains(name)) ? PAGE_HEIGHT * 4 : 0;
	};

	beforeEach(() => {
		const dimensions = {
			get: jest.fn((node: HTMLElement) => ({
				height: measure(node),
				marginTop: 0,
				marginBottom: 0,
				paddingH: 0,
			})),
			canUpdateAccumulatedHeight: jest.fn(
				(node: HTMLElement, height: number) =>
					Paginator.paginationInfo.accumulatedHeight.height + measure(node) <= height,
			),
			updateAccumulatedHeightNode: jest.fn((node: HTMLElement) => ({
				height: Paginator.paginationInfo.accumulatedHeight.height + measure(node),
				marginBottom: 0,
			})),
			updateAccumulatedHeightDim: jest.fn((dimension: { height: number }) => ({
				height: Paginator.paginationInfo.accumulatedHeight.height + dimension.height,
				marginBottom: 0,
			})),
			remeasure: jest.fn().mockResolvedValue(undefined),
		} as unknown as jest.Mocked<NodeDimensions>;

		Paginator.controlInfo = {
			signal: undefined,
			progress: { increase: jest.fn(), emit: jest.fn() },
			yieldTick: jest.fn().mockResolvedValue(undefined),
		} as any;
		Paginator.paginationInfo = {
			nodeDimension: dimensions,
			accumulatedHeight: { height: 0, marginBottom: 0 },
			printHandlers: {
				required: [openApiPrepareHandler.handle],
				conditional: [openApiHandler.handle, tableHandler.handle],
			},
		} as any;
		Paginator.printPageInfo = { usablePageHeight: PAGE_HEIGHT, pages: document.createElement("div") } as any;
	});

	test("deals the server's variables out row by row instead of losing them off the page", async () => {
		const source = document.createElement("div");
		source.appendChild(buildBlock());
		const pages = document.createElement("div");
		jest.spyOn(PagePaginator, "setUsablePageHeight").mockImplementation(() => undefined);
		const paginator = new PagePaginator(source, {
			paginationInfo: Paginator.paginationInfo,
			pages,
			controlInfo: Paginator.controlInfo,
		});
		await paginator.paginateNode(createPage(pages));

		expect(pages.querySelectorAll("tr.row")).toHaveLength(ROWS);
		expect([...pages.children].filter((page) => page.querySelector("tr.row")).length).toBeGreaterThan(1);
	});
});
