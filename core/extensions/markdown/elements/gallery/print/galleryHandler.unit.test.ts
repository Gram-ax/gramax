import galleryHandler from "@ext/markdown/elements/gallery/print/galleryHandler";
import type PagePaginator from "@ext/print/utils/pagination/PagePaginator";
import Paginator from "@ext/print/utils/pagination/Paginator";

jest.mock("@ext/print/utils/pagination/abort", () => ({ throwIfAborted: jest.fn() }));

const USABLE_HEIGHT = 100;

const createGallery = (itemsHeight: number) => {
	const gallery = document.createElement("div");
	gallery.dataset.component = "gallery";
	const items = document.createElement("div");
	items.dataset.galleryItems = "";
	Object.defineProperty(items, "offsetHeight", { value: itemsHeight });
	gallery.appendChild(items);
	return { gallery, items };
};

const createPaginator = (fits: boolean[], hasContent: boolean) => {
	const currentContainer = document.createElement("div");
	if (hasContent) currentContainer.appendChild(document.createElement("p"));
	return {
		currentContainer,
		createPage: jest.fn(),
		tryFitElement: jest.fn(() => fits.shift() ?? false),
		haveChildNodes: () => currentContainer.childNodes.length > 0,
		getUsableHeight: () => USABLE_HEIGHT,
		headingElements: [],
	} as unknown as jest.Mocked<PagePaginator>;
};

describe("galleryHandler", () => {
	beforeEach(() => {
		Paginator.controlInfo = { yieldTick: jest.fn().mockResolvedValue(undefined) } as never;
		Paginator.printPageInfo = { usablePageHeight: USABLE_HEIGHT } as never;
		Paginator.paginationInfo = {
			accumulatedHeight: { height: 0, marginBottom: 0 },
			nodeDimension: {
				get: jest.fn(() => ({ height: 300, marginTop: 0, marginBottom: 0, paddingH: 0 })),
				updateAccumulatedHeightDim: jest.fn(() => ({ height: USABLE_HEIGHT, marginBottom: 0 })),
			},
		} as never;
	});

	test("ignores other blocks", async () => {
		const other = document.createElement("div");
		expect(await galleryHandler.handle(other, createPaginator([], false))).toBe(false);
	});

	test("moves a gallery that does not fit to the next page", async () => {
		const { gallery, items } = createGallery(280);
		const paginator = createPaginator([false, true], true);

		expect(await galleryHandler.handle(gallery, paginator)).toBe(true);
		expect(paginator.createPage).toHaveBeenCalledTimes(1);
		expect(items.style.getPropertyValue("--gallery-scale")).toBe("");
	});

	test("shrinks a gallery taller than a whole page instead of cutting it", async () => {
		const { gallery, items } = createGallery(280);
		const paginator = createPaginator([false], false);

		await galleryHandler.handle(gallery, paginator);

		expect(paginator.createPage).not.toHaveBeenCalled();
		expect(Number(items.style.getPropertyValue("--gallery-scale"))).toBeCloseTo((USABLE_HEIGHT - 20) / 280);
		expect(paginator.currentContainer.contains(gallery)).toBe(true);
	});
});
