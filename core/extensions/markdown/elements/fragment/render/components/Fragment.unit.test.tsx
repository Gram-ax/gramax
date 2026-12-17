import ResourceService from "@core-ui/ContextServices/ResourceService/ResourceService";
import Fragment from "@ext/markdown/elements/fragment/render/components/Fragment";
import { render } from "@testing-library/react";
import { createElement, type ReactElement } from "react";

jest.mock("@core-ui/ContextServices/ResourceService/ResourceService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: { Provider: jest.fn(({ children }: { children: ReactElement }) => children) },
}));

const resourceArticles = () => jest.mocked(ResourceService.Provider).mock.calls.map(([props]) => props);

describe("resources of a fragment", () => {
	afterEach(() => jest.clearAllMocks());

	test("a top-level fragment loads them from the article's catalog", () => {
		render(
			createElement(Fragment, {
				id: "deep",
				type: "workspace",
				owner: "tools",
				content: [{ type: "text", text: "Deep text" }],
			}),
		);

		expect(resourceArticles()).toEqual([
			expect.objectContaining({ id: "deep", articleScope: "workspace", articleCatalog: undefined }),
		]);
	});

	test("a fragment nested in a scope fragment loads them from the catalog that owns the outer one", () => {
		const inner = { type: "fragment", attrs: { id: "inner", owner: "tools", content: ["Inner text"] } };

		render(createElement(Fragment, { id: "deep", type: "workspace", owner: "tools", content: [inner] }));

		expect(resourceArticles()).toEqual([
			expect.objectContaining({ id: "deep", articleScope: "workspace", articleCatalog: undefined }),
			expect.objectContaining({ id: "inner", articleScope: undefined, articleCatalog: "tools" }),
		]);
	});
});

describe("a fragment whose scope has not loaded its content", () => {
	const notReady = (state: "loading" | "failed") => ({
		reason: "scope-not-ready" as const,
		id: "req",
		state,
		text: { ru: `req: ${state}`, en: `req: ${state}` },
	});

	test("shows a neutral note while the content may still come", () => {
		const { container } = render(
			createElement(Fragment, { id: "req", type: "workspace", content: null, error: notReady("loading") }),
		);

		expect(container.textContent).toContain("req: loading");
		expect(container.querySelector("[role=alert]")).toBeNull();
	});

	test("shows an error once it failed", () => {
		const { container } = render(
			createElement(Fragment, { id: "req", type: "workspace", content: null, error: notReady("failed") }),
		);

		expect(container.querySelector("[role=alert]")?.textContent).toContain("req: failed");
	});
});
