import { act, renderHook } from "@testing-library/react";
import useDrawioEditor from "./useDrawioEditor";

jest.mock("@core-ui/ContextServices/Language", () => ({
	useUiLanguage: () => "en",
}));

jest.mock("@core-ui/ContextServices/ModalToOpenService/ModalToOpenService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: {
		setValue: jest.fn(),
		resetValue: jest.fn(),
		addModal: jest.fn(),
		removeModal: jest.fn(),
	},
}));

describe("useDrawioEditor cleanup", () => {
	afterEach(() => {
		for (const frame of Array.from(document.body.querySelectorAll("iframe"))) frame.remove();
		delete document.documentElement.dataset.drawioEditorActive;
		jest.restoreAllMocks();
	});

	it("stops the active Diagrams.net editor and clears drawioEditorActive on unmount", () => {
		const img = document.createElement("img");
		img.setAttribute("src", "<mxGraphModel/>");
		const imgRef = { current: img };

		const { result, unmount } = renderHook(() =>
			useDrawioEditor({
				diagramsServiceUrl: "https://diagram-renderer.example",
				imgRef,
				saveCallBack: jest.fn().mockResolvedValue(undefined),
				setImgData: jest.fn(),
			}),
		);

		act(() => {
			result.current();
		});

		const frame = document.body.querySelector("iframe");
		expect(frame).not.toBeNull();
		jest.spyOn(frame.contentWindow, "postMessage").mockImplementation(() => {});

		window.dispatchEvent(
			new MessageEvent("message", {
				source: frame.contentWindow,
				data: JSON.stringify({ event: "init" }),
			}),
		);

		expect(document.documentElement.dataset.drawioEditorActive).toBe("true");

		unmount();

		expect(document.body.querySelector("iframe")).toBeNull();
		expect(document.documentElement.dataset.drawioEditorActive).toBeUndefined();
	});
});
