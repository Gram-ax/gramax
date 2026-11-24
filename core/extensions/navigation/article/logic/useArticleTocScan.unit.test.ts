/**
 * @jest-environment jsdom
 */

import { useArticleTocStore } from "@ext/navigation/article/logic/ArticleTocStore";
import useArticleTocScan from "@ext/navigation/article/logic/useArticleTocScan";
import { act, renderHook } from "@testing-library/react";

let mockArticlePath = "a.md";

jest.mock("@core-ui/stores/ArticlePropsStore/ArticlePropsStore.provider", () => ({
	useArticlePropsStore: (selector: (state: { data: { ref: { path: string } } }) => unknown) =>
		selector({ data: { ref: { path: mockArticlePath } } }),
}));

const frames: FrameRequestCallback[] = [];
const flushFrames = () => act(() => frames.splice(0).forEach((frame) => frame(0)));

const mountArticle = (html: string) => {
	const article = document.createElement("div");
	article.innerHTML = html;
	const ref = { current: article };
	const view = renderHook(() => useArticleTocScan(ref));
	return { article, ...view };
};

const urls = () => useArticleTocStore.getState().items?.map((item) => item.url);

beforeEach(() => {
	mockArticlePath = "a.md";
	frames.length = 0;
	jest.spyOn(window, "requestAnimationFrame").mockImplementation((frame) => frames.push(frame));
	jest.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});
	useArticleTocStore.setState({ items: null });
});

afterEach(() => jest.restoreAllMocks());

describe("useArticleTocScan", () => {
	it("scans the article on mount", () => {
		mountArticle(`<h2 id="x" data-toc-heading="">X</h2>`);

		expect(urls()).toEqual(["#x"]);
	});

	it("rescans once per frame after the active tab switches", async () => {
		const html = `<div data-component="tabs" data-active-tab="0"><div class="tab" data-tab-index="0"><h2 id="first" data-toc-heading="">1</h2></div><div class="tab" data-tab-index="1"><h2 id="second" data-toc-heading="">2</h2></div></div>`;
		const { article } = mountArticle(html);
		const tabs = article.querySelector<HTMLElement>("[data-component=tabs]");

		tabs.dataset.activeTab = "1";
		tabs.dataset.activeTab = "0";
		tabs.dataset.activeTab = "1";
		await Promise.resolve();

		expect(frames).toHaveLength(1);
		flushFrames();
		expect(urls()).toEqual(["#second"]);
	});

	it("keeps the stored items when the scan finds the same headings", async () => {
		const { article } = mountArticle(`<h2 id="x" data-toc-heading="">X</h2>`);
		const stored = useArticleTocStore.getState().items;

		article.appendChild(document.createElement("p"));
		await Promise.resolve();
		flushFrames();

		expect(useArticleTocStore.getState().items).toBe(stored);
	});

	it("keeps the items unknown while the article view is loading", async () => {
		const { article } = mountArticle(`<div data-article-loading=""></div>`);

		expect(useArticleTocStore.getState().items).toBeNull();

		article.innerHTML = `<h2 id="x" data-toc-heading="">X</h2>`;
		await Promise.resolve();
		flushFrames();

		expect(urls()).toEqual(["#x"]);
	});

	it("clears the items of the previous article before scanning the next one", () => {
		const setItems = jest.fn(useArticleTocStore.getState().setItems);
		const { article, rerender } = mountArticle(`<h2 id="x" data-toc-heading="">X</h2>`);
		useArticleTocStore.setState({ setItems });

		mockArticlePath = "b.md";
		article.innerHTML = `<h2 id="y" data-toc-heading="">Y</h2>`;
		rerender();

		expect(setItems.mock.calls).toEqual([[null], [[{ level: 2, url: "#y", title: "Y", items: [] }]]]);
	});
});
