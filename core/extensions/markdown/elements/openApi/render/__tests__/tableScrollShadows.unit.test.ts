/**
 * @jest-environment jsdom
 */
import { TABLE_PORT_CLASS, TABLE_SCROLL_CLASS } from "@ext/markdown/elements/openApi/render/openApiMarkdown";
import watchTableScrollShadows from "@ext/markdown/elements/openApi/render/tableScrollShadows";

/** jsdom lays nothing out: a port is as wide as it is told, and the table in it as wide as that. */
const wideTable = (): HTMLElement => {
	const box = document.createElement("div");
	box.className = TABLE_SCROLL_CLASS;
	const port = document.createElement("div");
	port.className = TABLE_PORT_CLASS;
	Object.defineProperty(port, "clientWidth", { configurable: true, value: 600 });
	Object.defineProperty(port, "scrollWidth", { configurable: true, value: 1400 });
	port.appendChild(document.createElement("table"));
	box.appendChild(port);
	return box;
};

const mutationsDelivered = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("Shadows of a scrolling table in an OpenAPI description", () => {
	beforeAll(() => {
		window.ResizeObserver = class {
			observe() {}
			unobserve() {}
			disconnect() {}
		};
	});

	test("shade the edge a table continues past", () => {
		const root = document.createElement("div");
		const box = wideTable();
		root.appendChild(box);

		const release = watchTableScrollShadows(root);

		expect(box.hasAttribute("data-more-right")).toBe(true);
		expect(box.hasAttribute("data-more-left")).toBe(false);
		release();
	});

	// The viewer paints a document opened from the navigation tree a flush after it announces it, so its
	// tables arrive after the host has already looked for them.
	test("reach a table that enters the document after watching began", async () => {
		const root = document.createElement("div");
		const release = watchTableScrollShadows(root);

		const box = wideTable();
		root.appendChild(box);
		await mutationsDelivered();

		expect(box.hasAttribute("data-more-right")).toBe(true);
		release();
	});

	test("leave alone a table added after the watch was released", async () => {
		const root = document.createElement("div");
		watchTableScrollShadows(root)();

		const box = wideTable();
		root.appendChild(box);
		await mutationsDelivered();

		expect(box.hasAttribute("data-more-right")).toBe(false);
	});
});
