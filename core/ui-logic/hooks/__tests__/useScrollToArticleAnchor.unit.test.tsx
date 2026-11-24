/**
 * @jest-environment jsdom
 */

import "wouter/use-browser-location";
import type { ArticlePageData } from "@core/SitePresenter/types/ArticlePage";
import holdArticleAnchor from "@core-ui/hooks/holdArticleAnchor";
import useScrollToArticleAnchor from "@core-ui/hooks/useScrollToArticleAnchor";
import { act, renderHook } from "@testing-library/react";

jest.mock("@core-ui/ContextServices/ArticleRef", () => ({
	// biome-ignore lint/style/useNamingConvention: expected
	__esModule: true,
	default: { value: { current: {} } },
}));

jest.mock("@core-ui/hooks/holdArticleAnchor", () => ({
	// biome-ignore lint/style/useNamingConvention: expected
	__esModule: true,
	default: jest.fn(),
}));

const data = {} as ArticlePageData;

describe("useScrollToArticleAnchor", () => {
	let release: jest.Mock;

	beforeEach(() => {
		release = jest.fn();
		(holdArticleAnchor as jest.Mock).mockReset().mockReturnValue(release);
		window.history.replaceState(null, "", "/catalog/article");
	});

	test("holds the anchor the page was opened with", () => {
		window.history.replaceState(null, "", "/catalog/article#first");

		renderHook(() => useScrollToArticleAnchor(data));

		expect(holdArticleAnchor).toHaveBeenCalledTimes(1);
		expect(holdArticleAnchor).toHaveBeenLastCalledWith(expect.anything(), "first");
	});

	test("holds the new anchor when a native hash change moves to another hash of the same article", async () => {
		window.history.replaceState(null, "", "/catalog/article#first");
		renderHook(() => useScrollToArticleAnchor(data));

		await act(async () => {
			window.location.hash = "#native";
			await new Promise((resolve) => setTimeout(resolve));
		});

		expect(release).toHaveBeenCalledTimes(1);
		expect(holdArticleAnchor).toHaveBeenCalledTimes(2);
		expect(holdArticleAnchor).toHaveBeenLastCalledWith(expect.anything(), "native");
	});

	test("holds the new anchor when pushState moves to another hash of the same article", () => {
		window.history.replaceState(null, "", "/catalog/article#first");
		renderHook(() => useScrollToArticleAnchor(data));

		act(() => window.history.pushState(null, "", "/catalog/article#second"));

		expect(release).toHaveBeenCalledTimes(1);
		expect(holdArticleAnchor).toHaveBeenCalledTimes(2);
		expect(holdArticleAnchor).toHaveBeenLastCalledWith(expect.anything(), "second");
	});

	test("holds an anchor that appears on an article opened without one", () => {
		renderHook(() => useScrollToArticleAnchor(data));
		expect(holdArticleAnchor).not.toHaveBeenCalled();

		act(() => window.history.pushState(null, "", "/catalog/article#late"));

		expect(holdArticleAnchor).toHaveBeenCalledTimes(1);
		expect(holdArticleAnchor).toHaveBeenLastCalledWith(expect.anything(), "late");
	});

	test("holds the anchor again when a link to the anchor already in the address is clicked", () => {
		window.history.replaceState(null, "", "/catalog/article#first");
		renderHook(() => useScrollToArticleAnchor(data));
		const link = document.createElement("a");
		link.href = "#first";
		link.addEventListener("click", (event) => event.preventDefault());
		document.body.append(link);

		act(() => link.click());

		expect(release).toHaveBeenCalledTimes(1);
		expect(holdArticleAnchor).toHaveBeenCalledTimes(2);
		expect(holdArticleAnchor).toHaveBeenLastCalledWith(expect.anything(), "first");
		link.remove();
	});

	test("ignores a click on a link to another article with the same hash", () => {
		window.history.replaceState(null, "", "/catalog/article#first");
		renderHook(() => useScrollToArticleAnchor(data));
		const link = document.createElement("a");
		link.href = "/catalog/other#first";
		link.addEventListener("click", (event) => event.preventDefault());
		document.body.append(link);

		act(() => link.click());

		expect(holdArticleAnchor).toHaveBeenCalledTimes(1);
		link.remove();
	});

	test("lets the hold go when the hash is cleared", () => {
		window.history.replaceState(null, "", "/catalog/article#first");
		renderHook(() => useScrollToArticleAnchor(data));

		act(() => window.history.pushState(null, "", "/catalog/article"));

		expect(release).toHaveBeenCalledTimes(1);
		expect(holdArticleAnchor).toHaveBeenCalledTimes(1);
	});
});
