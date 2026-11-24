import { renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { Router } from "wouter";
import WebRouter from "../../../web/src/logic/Api/WebRouter";
import DocportalRouter from "./DocportalRouter";

const withBase = (base: string) => {
	window.__BASE_PATH__ = base;
	return ({ children }: { children: ReactNode }) => <Router base={base}>{children}</Router>;
};

describe("router base path", () => {
	beforeEach(() => window.history.replaceState(null, "", "/"));

	test("DocportalRouter keeps base_path on pushPath", async () => {
		const { result } = renderHook(() => DocportalRouter.use([]), { wrapper: withBase("/docs") });
		await result.current.pushPath("/catalog/en/article");
		expect(window.location.pathname).toBe("/docs/catalog/en/article");
	});

	test("DocportalRouter does not double an already prefixed path", async () => {
		const { result } = renderHook(() => DocportalRouter.use([]), { wrapper: withBase("/docs") });
		await result.current.pushPath("/docs/catalog/article");
		expect(window.location.pathname).toBe("/docs/catalog/article");
	});

	test("DocportalRouter keeps base_path on pushQuery", () => {
		window.history.replaceState(null, "", "/docs/catalog/article");
		const { result } = renderHook(() => DocportalRouter.use([]), { wrapper: withBase("/docs") });
		result.current.pushQuery({ a: "1" });
		expect(window.location.pathname).toBe("/docs/catalog/article");
		expect(window.location.search).toBe("?a=1");
	});

	test("WebRouter (web/cli/tauri) pushes the path as is, even inside a Router with a base", async () => {
		const { result } = renderHook(() => WebRouter.use([]), { wrapper: withBase("/site") });
		await result.current.pushPath("/site/catalog/article");
		expect(window.location.pathname).toBe("/site/catalog/article");
	});
});
