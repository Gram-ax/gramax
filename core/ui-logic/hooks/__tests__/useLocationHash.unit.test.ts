/**
 * @jest-environment jsdom
 */

import "wouter/use-browser-location";
import useLocationHash from "@core-ui/hooks/useLocationHash";
import { act, renderHook } from "@testing-library/react";

describe("useLocationHash", () => {
	beforeEach(() => window.history.replaceState(null, "", "/catalog/article"));

	test("returns the hash the page was opened with", () => {
		window.history.replaceState(null, "", "/catalog/article#opened");

		const { result } = renderHook(() => useLocationHash());

		expect(result.current).toBe("#opened");
	});

	test("follows a native hash change", async () => {
		const { result } = renderHook(() => useLocationHash());

		await act(async () => {
			window.location.hash = "#native";
			await new Promise((resolve) => setTimeout(resolve));
		});

		expect(result.current).toBe("#native");
	});

	test("follows a hash-only pushState that leaves the path alone", () => {
		const { result } = renderHook(() => useLocationHash());

		act(() => window.history.pushState(null, "", "/catalog/article#pushed"));

		expect(result.current).toBe("#pushed");
	});

	test("follows a hash cleared by replaceState", () => {
		window.history.replaceState(null, "", "/catalog/article#first");
		const { result } = renderHook(() => useLocationHash());

		act(() => window.history.replaceState(null, "", "/catalog/article"));

		expect(result.current).toBe("");
	});
});
