import { act, render } from "@testing-library/react";
import { createElement } from "react";

const mockDefineOpenApiElements = jest.fn();

jest.mock("@gramax/openapi-viewer", () => ({ defineOpenApiElements: mockDefineOpenApiElements }));
jest.mock("@ext/markdown/elements/openApi/render/openApiRequestExecutor", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: { supportsCookieHeader: true, execute: jest.fn() },
}));
jest.mock("@ext/markdown/elements/openApi/render/tableScrollShadows", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: () => () => undefined,
}));

import OpenApiViewer from "@ext/markdown/elements/openApi/render/OpenApiViewer";
import openApiRequestExecutor from "@ext/markdown/elements/openApi/render/openApiRequestExecutor";

/**
 * Building the executor and handing it to the viewer are two separate steps, and only the second one makes
 * Try it out work. Nothing else can catch the gap: the executor's own suite passes while the option is never
 * passed, and a desktop-only transport has no e2e — the browser build never takes this path at all.
 */
describe("Try it out transport reaches the viewer", () => {
	// `defineOpenApiElements` is mocked away, so nothing registers `<openapi-doc>` and the element the
	// component creates would be an inert HTMLUnknownElement. The stub gives it the surface the component
	// touches — and nothing more, so the test stays about wiring rather than about the viewer.
	beforeAll(() => {
		customElements.define(
			"openapi-doc",
			class extends HTMLElement {
				render() {}
				setPrintMode() {}
			},
		);
	});

	it("Registers the elements with the request executor", async () => {
		await act(async () => {
			render(createElement(OpenApiViewer, { spec: { openapi: "3.0.0" } as never }));
		});

		expect(mockDefineOpenApiElements).toHaveBeenCalledWith(
			expect.objectContaining({ requestExecutor: openApiRequestExecutor }),
		);
	});
});
