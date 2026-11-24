import codeBlockHandler from "@ext/markdown/elements/codeBlockLowlight/print/codeBlockHandler";
import { PaginationAbortError } from "@ext/print/utils/pagination/abort";
import { NodeDimensions } from "@ext/print/utils/pagination/NodeDimensions";
import PagePaginator from "@ext/print/utils/pagination/PagePaginator";
import Paginator from "@ext/print/utils/pagination/Paginator";
import { createPage } from "@ext/print/utils/pagination/pageElements";

const PAGE_HEIGHT = 100;
const LINE_HEIGHT = 20;

/** jsdom lays nothing out: every node's height is the one its fixture declares. */
Object.defineProperty(HTMLElement.prototype, "offsetHeight", {
	configurable: true,
	get(this: HTMLElement) {
		return Number(this.dataset.h ?? 0);
	},
});

const codeBlock = (lines: string[]): HTMLElement => {
	const height = lines.length * LINE_HEIGHT;
	const pre = document.createElement("pre");
	pre.dataset.h = String(height);
	pre.innerHTML = `<div class="child-wrapper" style="line-height: ${LINE_HEIGHT}px" data-h="${height}">${lines
		.map((line) => `<div class="code-line" data-h="${LINE_HEIGHT}">${line}</div>`)
		.join("")}</div>`;
	return pre;
};

const numberedLines = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => `line ${from + i}`);

const blockOfHeight = (height: number): HTMLElement => {
	const paragraph = document.createElement("p");
	paragraph.dataset.h = String(height);
	return paragraph;
};

const prepare = async (source: HTMLElement, signal?: AbortSignal): Promise<HTMLElement> => {
	const yieldTick = jest.fn().mockResolvedValue(undefined);
	const pages = document.createElement("div");
	Paginator.controlInfo = { signal, progress: { increase: jest.fn(), emit: jest.fn() }, yieldTick } as never;
	Paginator.paginationInfo = {
		nodeDimension: await NodeDimensions.init(source, yieldTick),
		accumulatedHeight: NodeDimensions.createInitial(),
		printHandlers: { required: [codeBlockHandler.handle], conditional: [] },
	};
	Paginator.printPageInfo = { usablePageHeight: PAGE_HEIGHT, pages };
	return pages;
};

const paginate = async (...blocks: HTMLElement[]): Promise<HTMLElement[]> => {
	const source = document.createElement("div");
	source.append(...blocks);
	const pages = await prepare(source);
	const paginator = new PagePaginator(source, {
		paginationInfo: Paginator.paginationInfo,
		pages,
		controlInfo: Paginator.controlInfo,
	});
	await paginator.paginateNode(createPage(pages));
	return Array.from(pages.children) as HTMLElement[];
};

const codeLinesOn = (page: HTMLElement) => Array.from(page.querySelectorAll(".code-line"), (line) => line.textContent);

describe("codeBlockPagination", () => {
	it("refuses a code block without .child-wrapper", async () => {
		const pre = document.createElement("pre");
		pre.textContent = "some code";

		await expect(paginate(pre)).rejects.toThrow("CodeBlock without .child-wrapper");
	});

	it("handles empty child-wrapper", async () => {
		const pages = await paginate(codeBlock([]));

		expect(pages).toHaveLength(1);
		expect(pages[0].querySelectorAll("pre > .child-wrapper")).toHaveLength(1);
		expect(codeLinesOn(pages[0])).toEqual([]);
	});

	it("paginates simple code lines within single page", async () => {
		const pages = await paginate(codeBlock(numberedLines(0, 5)));

		expect(pages).toHaveLength(1);
		expect(pages[0].querySelectorAll("pre")).toHaveLength(1);
		expect(codeLinesOn(pages[0])).toEqual(numberedLines(0, 5));
	});

	it("splits code lines across multiple pages when needed", async () => {
		const pages = await paginate(codeBlock(numberedLines(0, 10)));

		expect(pages.map((page) => page.querySelectorAll("pre > .child-wrapper").length)).toEqual([1, 1]);
		expect(pages.map(codeLinesOn)).toEqual([numberedLines(0, 5), numberedLines(5, 10)]);
	});

	it("handles code lines with styled spans", async () => {
		const styledLine = `<span class="hljs-keyword">const</span> answer = 42`;

		const pages = await paginate(codeBlock([styledLine]));

		expect(pages[0].querySelector(".code-line").innerHTML).toBe(styledLine);
	});

	it("preserves line breaks between code lines", async () => {
		const pages = await paginate(codeBlock(numberedLines(0, 3)));

		expect(pages[0].querySelector(".child-wrapper").textContent).toBe("line 0\nline 1\nline 2");
	});

	// Seven lines leave two, 40px, on the second page.
	it.each([
		[60, 2],
		[61, 3],
	])("books the lines left on its last page, so a %ipx block after it lands on page %i", async (height, page) => {
		const after = blockOfHeight(height);

		const pages = await paginate(codeBlock(numberedLines(0, 7)), after);

		expect(pages).toHaveLength(page);
		expect(pages[page - 1].contains(after)).toBe(true);
	});

	it("handles abort signal", async () => {
		const abortController = new AbortController();
		abortController.abort();
		const pre = codeBlock(numberedLines(0, 1));
		const source = document.createElement("div");
		source.append(pre);
		const pages = await prepare(source, abortController.signal);

		await expect(codeBlockHandler.handle(pre, { currentContainer: createPage(pages) } as never)).rejects.toThrow(
			PaginationAbortError,
		);
	});
});
