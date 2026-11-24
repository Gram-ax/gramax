import PdfRenderer from "@ext/markdown/elements/file/edit/components/Preview/Views/PdfRenderer";
import { PDFRenderer } from "@ext/markdown/elements/file/edit/logic/Preview/PDFRenderer";
import { render, waitFor } from "@testing-library/react";

jest.mock("@ext/markdown/elements/file/edit/logic/Preview/PDFRenderer", () => ({ PDFRenderer: jest.fn() }));

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

const deferred = <T,>() => {
	let reject: (error: Error) => void;
	const promise = new Promise<T>((_, rej) => {
		reject = rej;
	});
	return { promise, reject };
};

const mockRenderer = (behaviour: { loadDocument: () => Promise<number>; render: () => Promise<void> }) => {
	const renderer = {
		destroyed: false,
		loadDocument: jest.fn(behaviour.loadDocument),
		render: jest.fn(behaviour.render),
		destroy: jest.fn(async () => {
			renderer.destroyed = true;
		}),
	};
	jest.mocked(PDFRenderer).mockImplementation(() => renderer as unknown as PDFRenderer);
	return renderer;
};

const file = new File([], "document.pdf");

beforeAll(() => {
	global.IntersectionObserver = class {
		observe() {}
		disconnect() {}
	} as unknown as typeof IntersectionObserver;
});

describe("errors of a closed PDF preview", () => {
	test("a render cut short by closing the preview reports nothing", async () => {
		const rendering = deferred<void>();
		const renderer = mockRenderer({ loadDocument: async () => 2, render: () => rendering.promise });
		const onError = jest.fn();

		const { unmount } = render(<PdfRenderer file={file} onError={onError} />);
		await waitFor(() => expect(renderer.render).toHaveBeenCalled());
		unmount();
		rendering.reject(new Error("Rendering cancelled"));
		await flush();

		expect(renderer.destroy).toHaveBeenCalled();
		expect(onError).not.toHaveBeenCalled();
	});

	test("a load cut short by closing the preview reports nothing", async () => {
		const loading = deferred<number>();
		const renderer = mockRenderer({ loadDocument: () => loading.promise, render: async () => {} });
		const onError = jest.fn();

		const { unmount } = render(<PdfRenderer file={file} onError={onError} />);
		await waitFor(() => expect(renderer.loadDocument).toHaveBeenCalled());
		unmount();
		loading.reject(new Error("Loading aborted"));
		await flush();

		expect(onError).not.toHaveBeenCalled();
	});

	test("a render that fails while the preview is open is reported once", async () => {
		const error = new Error("broken page");
		mockRenderer({
			loadDocument: async () => 2,
			render: async () => {
				throw error;
			},
		});
		const onError = jest.fn();

		render(<PdfRenderer file={file} onError={onError} />);

		await waitFor(() => expect(onError).toHaveBeenCalledTimes(1));
		expect(onError).toHaveBeenCalledWith(error);
	});
});
