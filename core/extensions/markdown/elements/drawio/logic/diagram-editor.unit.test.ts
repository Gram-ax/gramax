import CatalogLayout from "@components/Layouts/CatalogLayout/CatalogLayout";
import { useNativeTitlebarOffset } from "@core-ui/hooks/useNativeTitlebarOffset";
import { render, renderHook } from "@testing-library/react";
import { FloatingPanelLayer } from "@ui-kit/FloatingPanel/components/FloatingPanelLayer";
import { Buffer } from "buffer";
import { createElement } from "react";
import { deflateRawSync, inflateRawSync } from "zlib";
import DiagramEditor from "./diagram-editor";

const PAGE_NAME = "Клеммы и внешние соединения";
const LABEL = "Питание привода · P2(−) 🔌";
const MODEL = `<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/><mxCell id="label" value="${LABEL}" vertex="1" parent="1"><mxGeometry x="0" y="0" width="300" height="30" as="geometry"/></mxCell></root></mxGraphModel>`;

const createSvg = (compressed = false) => {
	const model = compressed ? deflateRawSync(encodeURIComponent(MODEL)).toString("base64") : MODEL;
	const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
	svg.setAttribute(
		"content",
		`<mxfile compressed="${compressed}"><diagram name="${PAGE_NAME}">${model}</diagram></mxfile>`,
	);
	return new XMLSerializer().serializeToString(svg);
};

const createImage = (data: string) => {
	const image = document.createElement("img");
	image.setAttribute("src", data);
	return image;
};

describe("DiagramEditor loading", () => {
	let editor: InstanceType<typeof DiagramEditor>;

	beforeEach(() => {
		editor = new DiagramEditor(null, null, null, null, null, null);
	});

	afterEach(() => {
		editor.stopEditing();
		jest.restoreAllMocks();
	});

	const loadDiagram = (element: Element) => {
		editor.editElement("https://diagram-renderer.example", element, jest.fn());
		const postMessage = jest.spyOn(editor.frame.contentWindow, "postMessage");
		editor.handleMessage({ event: "init" });
		expect(postMessage).toHaveBeenCalledTimes(1);
		return JSON.parse(postMessage.mock.calls[0][0] as string) as { action: string; xml: string };
	};

	it.each([false, true])("preserves Unicode in SVG with compressed=%s", (compressed) => {
		const svg = createSvg(compressed);
		const image = createImage(`data:image/svg+xml;base64,${Buffer.from(svg, "utf8").toString("base64")}`);
		const message = loadDiagram(image);

		expect(message.action).toBe("load");
		// draw.io 24.3.1 uses atob without decoding UTF-8 for Base64 SVG load messages.
		const loadedSvg = message.xml.startsWith("data:image/svg+xml;base64,")
			? window.atob(message.xml.substring(26))
			: message.xml;
		const svgDocument = new DOMParser().parseFromString(loadedSvg, "application/xml");
		expect(svgDocument.querySelector("parsererror")).toBeNull();
		const content = svgDocument.documentElement.getAttribute("content");
		const mxfile = new DOMParser().parseFromString(content, "application/xml");
		const diagram = mxfile.querySelector("diagram");
		expect(diagram.getAttribute("name")).toBe(PAGE_NAME);
		const model = compressed
			? new DOMParser().parseFromString(
					decodeURIComponent(inflateRawSync(Buffer.from(diagram.textContent, "base64")).toString()),
					"application/xml",
				)
			: mxfile;
		expect(model.querySelector('mxCell[id="label"]').getAttribute("value")).toBe(LABEL);
		expect(editor.format).toBe("xmlsvg");
		expect(image.getAttribute("src")).toMatch(/^data:image\/svg\+xml;base64,/);
	});

	it.each([
		{ name: "PNG", data: "data:image/png;base64,iVBORw0KGgo=", format: "xmlpng" },
		{ name: "plain XML", data: MODEL, format: "xml" },
		{ name: "UTF-8 SVG data URI", data: `data:image/svg+xml;utf8,${createSvg()}`, format: "xmlsvg" },
	])("preserves $name input", ({ data, format }) => {
		const message = loadDiagram(createImage(data));

		expect(message.xml).toBe(data);
		expect(editor.format).toBe(format);
	});

	it("preserves the model from an inline SVG", () => {
		const content = `<mxfile><diagram name="${PAGE_NAME}">${MODEL}</diagram></mxfile>`;
		const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
		svg.setAttribute("content", content);

		expect(loadDiagram(svg).xml).toBe(content);
		expect(editor.format).toBe("xmlsvg");
	});
});

describe("DiagramEditor frame layout", () => {
	let editor: InstanceType<typeof DiagramEditor>;

	beforeEach(() => {
		editor = new DiagramEditor(null, null, null, null, null, null);
	});

	afterEach(() => {
		editor.stopEditing();
		jest.restoreAllMocks();
	});

	const parseStyleDeclarations = (style: string) =>
		Object.fromEntries(
			style
				.split(";")
				.map((part) => part.trim())
				.filter(Boolean)
				.map((part) => {
					const colon = part.indexOf(":");
					return [part.slice(0, colon).trim().toLowerCase(), part.slice(colon + 1).trim()];
				}),
		);

	it.each([
		["left", "1.45rem"],
		["right", "36px"],
	] as const)(
		"offsets the editor iframe below native window controls on %s via --catalog-titlebar-offset",
		(side, expectedOffset) => {
			const { unmount } = renderHook(() => useNativeTitlebarOffset(side));
			try {
				expect(document.documentElement.style.getPropertyValue("--catalog-titlebar-offset")).toBe(
					expectedOffset,
				);

				// jsdom's cssstyle drops var()/calc(var()) declarations when later style mutations re-serialize
				// the attribute (setWaiting sets pointerEvents), so capture the style written to the iframe.
				let frameStyleAttr: string | undefined;
				const originalSetAttribute = Element.prototype.setAttribute;
				jest.spyOn(Element.prototype, "setAttribute").mockImplementation(function (
					this: Element,
					name: string,
					value: string,
				) {
					if (this.tagName === "IFRAME" && name === "style") frameStyleAttr = value;
					return originalSetAttribute.call(this, name, value);
				});
				editor.editElement("https://diagram-renderer.example", createImage(MODEL), jest.fn());
				const declarations = parseStyleDeclarations(frameStyleAttr ?? "");

				expect(declarations.top).toBe("var(--catalog-titlebar-offset, 0px)");
				expect(declarations.height).toBe("calc(100% - var(--catalog-titlebar-offset, 0px))");
				expect(declarations.position).toBe("fixed");
				expect(declarations.left).toBe("0");
				expect(declarations.width).toBe("100%");
				expect(declarations["z-index"]).toBe("999");
				expect(declarations.visibility).toBe("hidden");
			} finally {
				unmount();
			}
		},
	);

	it("keeps the titlebar offset and falls back to 0px when no native titlebar offset is set", () => {
		expect(document.documentElement.style.getPropertyValue("--catalog-titlebar-offset")).toBe("");

		editor.editElement("https://diagram-renderer.example", createImage(MODEL), jest.fn());
		jest.spyOn(editor.frame.contentWindow, "postMessage").mockImplementation(() => {});
		editor.handleMessage({ event: "init" });

		const declarations = parseStyleDeclarations(editor.getFrameStyle());
		expect(declarations.top).toBe("var(--catalog-titlebar-offset, 0px)");
		expect(declarations.height).toBe("calc(100% - var(--catalog-titlebar-offset, 0px))");
		expect(editor.frame.style.visibility).toBe("visible");
		expect(editor.frame.style.position).toBe("fixed");
	});

	it("hides CatalogLayout while the editor is active so underlying chrome does not peek into the titlebar strip", () => {
		const { container, unmount } = render(
			createElement(CatalogLayout, null, createElement("div", null, "article")),
		);
		try {
			const layout = container.querySelector(".catalog-layout") as HTMLElement;
			expect(getComputedStyle(layout).visibility).not.toBe("hidden");

			editor.editElement("https://diagram-renderer.example", createImage(MODEL), jest.fn());
			// Still loading: keep catalog layout visible behind the loading modal until init reveals the iframe.
			expect(document.documentElement.dataset.drawioEditorActive).toBeUndefined();
			expect(getComputedStyle(layout).visibility).not.toBe("hidden");

			jest.spyOn(editor.frame.contentWindow, "postMessage").mockImplementation(() => {});
			editor.handleMessage({ event: "init" });

			expect(document.documentElement.dataset.drawioEditorActive).toBe("true");
			expect(getComputedStyle(layout).visibility).toBe("hidden");
			expect(getComputedStyle(layout).pointerEvents).toBe("none");

			editor.stopEditing();

			expect(document.documentElement.dataset.drawioEditorActive).toBeUndefined();
			expect(getComputedStyle(layout).visibility).not.toBe("hidden");
		} finally {
			unmount();
		}
	});

	it("marks the FloatingPanelLayer portal to hide while the Diagrams.net editor is active", () => {
		const { unmount } = render(
			createElement(FloatingPanelLayer, null, createElement("div", { "data-testid": "floating-panel-child" })),
		);
		try {
			const child = document.body.querySelector('[data-testid="floating-panel-child"]');
			const portal = child?.parentElement;
			expect(portal).not.toBeNull();
			expect(portal?.className).toContain("[html[data-drawio-editor-active=true]_&]:invisible");
			expect(portal?.className).toContain("[html[data-drawio-editor-active=true]_&]:[&>*]:!pointer-events-none");
		} finally {
			unmount();
		}
	});
});
