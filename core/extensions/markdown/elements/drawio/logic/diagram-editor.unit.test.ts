import { Buffer } from "buffer";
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
