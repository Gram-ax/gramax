import { FilePreview } from "@ext/markdown/elements/file/edit/components/Preview/FilePreview";
import { render, waitFor } from "@testing-library/react";

const mockPreview = jest.fn(async () => {});
const mockDestroy = jest.fn();

jest.mock("pptx-preview", () => ({
	init: jest.fn(() => ({
		preview: mockPreview,
		destroy: mockDestroy,
		pptx: { slides: [{}] },
	})),
}));

beforeEach(() => {
	jest.clearAllMocks();
});

describe("PptxRenderer", () => {
	test("centers slides with horizontal auto margins inside the block preview wrapper", async () => {
		const file = new File([new Uint8Array([1, 2, 3])], "slides.pptx");
		Object.defineProperty(file, "arrayBuffer", {
			value: jest.fn(async () => new Uint8Array([1, 2, 3]).buffer),
		});

		const { container } = render(<FilePreview file={file} />);

		await waitFor(() => expect(mockPreview).toHaveBeenCalledTimes(1));

		const scaleWrapper = container.querySelector<HTMLElement>('.file-preview-scale[data-preview-type="pptx"]');
		expect(scaleWrapper).not.toBeNull();
		expect(scaleWrapper.classList.contains("grid")).toBe(false);

		const pptxContainer = scaleWrapper.firstElementChild as HTMLElement | null;
		expect(pptxContainer).not.toBeNull();
		expect(pptxContainer.classList.contains("mx-auto")).toBe(true);
		expect(pptxContainer.classList.contains("justify-self-center")).toBe(false);
	});
});
