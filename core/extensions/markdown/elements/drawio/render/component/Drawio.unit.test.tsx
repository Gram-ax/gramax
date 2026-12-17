import MediaRenderer from "@components/Atoms/Image/modalImage/MediaRenderer";
import { Base64ToDataImage } from "@core-ui/Base64Converter";
import ModalToOpenService from "@core-ui/ContextServices/ModalToOpenService/ModalToOpenService";
import ModalToOpen from "@core-ui/ContextServices/ModalToOpenService/model/ModalsToOpen";
import {
	renderInResourceStore,
	settle,
} from "@core-ui/ContextServices/ResourceService/__tests__/renderInResourceStore";
import { loadInternalData } from "@core-ui/ContextServices/ResourceService/utils/utils";
import DiagramEditor from "@ext/markdown/elements/drawio/logic/diagram-editor";
import Drawio from "@ext/markdown/elements/drawio/render/component/Drawio";
import { act, fireEvent, render, within } from "@testing-library/react";
import { createRef } from "react";

const passthrough = () => {
	const react = require("react");
	return ({ children }: { children?: unknown }) => react.createElement("div", null, children);
};

jest.mock("@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider", () => {
	const creator = {};
	const getCreator = () => creator;
	return { useApiUrlCreator: getCreator, useGetApiUrlCreator: () => getCreator };
});
jest.mock("@core-ui/ContextServices/ResourceService/utils/utils", () => ({
	checkLfsPointer: () => undefined,
	loadInternalData: jest.fn(),
	loadExternalData: jest.fn(),
	getNoParentResource: jest.fn(),
}));
jest.mock("@ext/markdown/elements/diagrams/component/DiagramError", () => {
	const react = require("react");
	return {
		// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
		__esModule: true,
		default: () => react.createElement("div", { "data-testid": "diagram-error" }),
	};
});
jest.mock("@ext/article/Components/ArticleComponentResizer", () => ({
	ArticleComponentResizer: passthrough(),
}));
jest.mock("@ext/markdown/elements/comment/edit/components/View/BlockCommentView", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: passthrough(),
}));
jest.mock("@core-ui/hooks/useElementInViewport", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: () => true,
}));

jest.mock("react-zoom-pan-pinch", () => ({
	TransformComponent: passthrough(),
}));
jest.mock("@ext/markdown/elements/image/render/components/ObjectRenderer", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: () => null,
}));

const SRC = "./media-ecosystem-2027.drawio.svg";
const FILTERED_DRAWIO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="1260px" height="600px" viewBox="0 0 1260 600" content="&lt;mxfile&gt;&lt;diagram id=&quot;d1&quot;/&gt;&lt;/mxfile&gt;">
	<defs>
		<style type="text/css">text { font-family: sans-serif; }</style>
		<filter id="card-shadow"><feDropShadow dx="0" dy="1" stdDeviation="2"/></filter>
	</defs>
	<g id="node-m1" filter="url(#card-shadow)">
		<rect x="42" y="148" width="229" height="100" rx="8" fill="#ffffff" stroke="#15803d"/>
		<text x="54" y="170">OLV (34% • 38 млн ₽)</text>
	</g>
</svg>`;

describe("Drawio SVG rendering", () => {
	const originalPointerEvent = globalThis.PointerEvent;

	beforeEach(() => {
		jest.mocked(loadInternalData).mockReset();
		URL.createObjectURL = jest.fn(() => "blob:diagram");
		URL.revokeObjectURL = jest.fn();
		jest.spyOn(ModalToOpenService, "setValue").mockImplementation(() => {});
		jest.spyOn(ModalToOpenService, "resetValue").mockImplementation(() => {});
		if (typeof globalThis.PointerEvent === "undefined") {
			// jsdom lacks PointerEvent, which useDoubleTap checks via instanceof.
			globalThis.PointerEvent = MouseEvent as unknown as typeof PointerEvent;
		}
	});

	afterEach(() => {
		globalThis.PointerEvent = originalPointerEvent;
		for (const frame of Array.from(document.body.querySelectorAll("iframe"))) frame.remove();
		delete document.documentElement.dataset.drawioEditorActive;
		jest.restoreAllMocks();
	});

	it("renders a .drawio.svg with SVG filters in an isolated shadow root instead of <img> and opens modal preview as SVG", async () => {
		jest.mocked(loadInternalData).mockResolvedValueOnce({ buffer: Buffer.from(FILTERED_DRAWIO_SVG, "utf8") });
		const openEditor = jest.fn();
		const ref = createRef<HTMLElement>();

		const { view } = renderInResourceStore(
			<Drawio
				height="600px"
				id="drawio-1"
				openEditor={openEditor}
				ref={ref}
				src={SRC}
				title="Media funnel"
				width="1260px"
			/>,
		);
		await settle();

		const root = view.getByTestId("drawio");
		expect(root.querySelector("img")).toBeNull();

		const host = view.getByRole("img");
		expect(host.shadowRoot).not.toBeNull();
		const svg = host.shadowRoot?.querySelector("svg");
		expect(svg).not.toBeNull();
		expect(svg?.getAttribute("aria-hidden")).toBe("true");
		expect(svg?.hasAttribute("content")).toBe(false);
		expect(svg?.querySelector('g[filter="url(#card-shadow)"] text')?.textContent).toBe("OLV (34% • 38 млн ₽)");

		fireEvent.doubleClick(host);
		expect(ModalToOpenService.setValue).toHaveBeenCalledWith(
			ModalToOpen.MediaPreview,
			expect.objectContaining({
				svg: expect.stringContaining('filter="url(#card-shadow)"'),
				downloadSrc: SRC,
				modalEdit: openEditor,
				modalClassName: "bg-[var(--color-diagram-bg)] rounded-[var(--radius-large)] p-5",
			}),
		);
		const modalProps = jest.mocked(ModalToOpenService.setValue).mock.calls[0][1] as {
			src?: string;
			svg?: string;
			modalClassName?: string;
		};
		expect(modalProps.src).toBeUndefined();

		const onMaxScaleChange = jest.fn();
		const preview = render(
			<MediaRenderer
				id="preview-1"
				modalClassName={modalProps.modalClassName}
				objects={[]}
				onMaxScaleChange={onMaxScaleChange}
				openedElement={ref}
				svg={modalProps.svg}
			/>,
		);
		const previewHost = within(preview.container).getByRole("img");
		expect(previewHost.className).toContain("bg-[var(--color-diagram-bg)]");
		expect(previewHost.className).toContain("p-5");
		expect(previewHost.shadowRoot?.querySelector('g[filter="url(#card-shadow)"] text')?.textContent).toBe(
			"OLV (34% • 38 млн ₽)",
		);
	});

	it("preserves DiagramEditor load/export round-trip on the shadow host and clears cached data on reload", async () => {
		const initialBuffer = Buffer.from(FILTERED_DRAWIO_SVG, "utf8");
		const updatedSvg = FILTERED_DRAWIO_SVG.replace("OLV (34% • 38 млн ₽)", "Updated Card");
		jest.mocked(loadInternalData)
			.mockResolvedValueOnce({ buffer: initialBuffer })
			.mockResolvedValueOnce({ buffer: Buffer.from(updatedSvg, "utf8") });

		const ref = createRef<HTMLElement>();
		const { store } = renderInResourceStore(
			<Drawio height="600px" id="drawio-edit" ref={ref} src={SRC} title="" width="1260px" />,
		);
		await settle();

		const host = ref.current;
		expect(host).not.toBeNull();
		host?.setAttribute("data", Base64ToDataImage(initialBuffer.toString("base64")));

		const saveCallBack = jest.fn();
		const editor = DiagramEditor.editElement("https://diagram-renderer.example", host, saveCallBack);
		const postMessage = jest.spyOn(editor.frame.contentWindow, "postMessage").mockImplementation(() => {});
		editor.handleMessage({ event: "init" });

		const loadMessage = JSON.parse(postMessage.mock.calls[0][0] as string) as { action: string; xml: string };
		expect(loadMessage.action).toBe("load");
		expect(loadMessage.xml).toContain("OLV (34% • 38 млн ₽)");
		expect(loadMessage.xml).toContain("&lt;mxfile&gt;");
		expect(editor.format).toBe("xmlsvg");

		const exportedData = Base64ToDataImage(Buffer.from(updatedSvg, "utf8").toString("base64"));
		editor.handleMessage({ event: "export", data: exportedData });
		expect(host?.getAttribute("data")).toBe(exportedData);

		act(() => store.getState().clear());
		await settle();

		expect(host?.hasAttribute("data")).toBe(false);
		expect(host?.shadowRoot?.querySelector('g[filter="url(#card-shadow)"] text')?.textContent).toBe("Updated Card");
	});

	it("keeps rendering raster PNG drawio files through <img>", async () => {
		const pngHeader = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
		jest.mocked(loadInternalData).mockResolvedValueOnce({ buffer: pngHeader });

		const { view } = renderInResourceStore(
			<Drawio height="100px" id="drawio-png" src="./diagram.drawio.png" title="" width="200px" />,
		);
		await settle();

		const img = view.getByTestId("drawio").querySelector("img");
		expect(img).not.toBeNull();
		expect(img?.getAttribute("src")).toBe("blob:diagram");
	});
});
