/**
 * @jest-environment jsdom
 *
 * The two node options an author toggles from the block's own controls — the header and the Schemas block —
 * reach the viewer as properties on a custom element, not as React props. The wrapper has to hand them over
 * and redraw, and the document has to survive that: the author toggles a block, not the article.
 */
import OpenApiViewer from "@ext/markdown/elements/openApi/render/OpenApiViewer";
import type { OpenApiSpec } from "@gramax/openapi-viewer";
import { act, render } from "@testing-library/react";
import { createElement } from "react";

const SPEC = {
	openapi: "3.0.4",
	info: { title: "Petstore", version: "1.0.0" },
	tags: [{ name: "Pets" }],
	paths: {
		"/pets": {
			get: {
				tags: ["Pets"],
				operationId: "listPets",
				summary: "List pets",
				responses: { 200: { description: "ok" } },
			},
		},
	},
	components: { schemas: { Pet: { type: "object", properties: { id: { type: "integer" } } } } },
} as unknown as OpenApiSpec;

const drawn = () => ({
	operations: document.querySelectorAll(".op-card").length,
	models: document.querySelectorAll(".model-card").length,
});

const settle = async () => {
	await act(async () => {
		await Promise.resolve();
	});
};

describe("The block's own options", () => {
	test("hiding the Schemas block leaves the operations where they are", async () => {
		const view = render(createElement(OpenApiViewer, { spec: SPEC, hideSchemas: false }));
		await settle();
		expect(drawn()).toEqual({ operations: 1, models: 1 });

		view.rerender(createElement(OpenApiViewer, { spec: SPEC, hideSchemas: true }));
		await settle();
		expect(drawn()).toEqual({ operations: 1, models: 0 });

		view.rerender(createElement(OpenApiViewer, { spec: SPEC, hideSchemas: false }));
		await settle();
		expect(drawn()).toEqual({ operations: 1, models: 1 });
	});

	// `hideInfo` takes the title, the description and the metadata off — not the header itself, which also
	// carries the server block.
	test("hiding the title and description leaves the operations where they are", async () => {
		const view = render(createElement(OpenApiViewer, { spec: SPEC, hideInfo: false }));
		await settle();
		expect(drawn().operations).toBe(1);
		expect(document.querySelectorAll(".doc-info")).toHaveLength(1);

		view.rerender(createElement(OpenApiViewer, { spec: SPEC, hideInfo: true }));
		await settle();
		expect(drawn().operations).toBe(1);
		expect(document.querySelectorAll(".doc-info")).toHaveLength(0);
	});
	// An option the block was mounted with is not a toggle: nothing should ever have been drawn without it.
	test("the first paint already carries the options the block was mounted with", async () => {
		const painted: number[] = [];
		const record = () => painted.push(document.querySelectorAll(".model-card").length);
		document.addEventListener("openapi-updated", record);
		try {
			render(createElement(OpenApiViewer, { spec: SPEC, hideSchemas: true }));
			await settle();
			expect(painted.filter((count) => count > 0)).toEqual([]);
			expect(drawn()).toEqual({ operations: 1, models: 0 });
		} finally {
			document.removeEventListener("openapi-updated", record);
		}
	});
});
