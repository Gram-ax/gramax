import resolveFrontendModule from "@app/resolveModule/frontend";
import { PDFRenderer } from "@ext/markdown/elements/file/edit/logic/Preview/PDFRenderer";

jest.mock("@app/resolveModule/frontend", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: jest.fn(),
}));

const PAGES = 5;

class ObserverStub {
	static instances: ObserverStub[] = [];
	observe = jest.fn();
	disconnect = jest.fn();

	constructor(readonly callback: IntersectionObserverCallback) {
		ObserverStub.instances.push(this);
	}
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

const setup = () => {
	const page = {
		getViewport: ({ scale }: { scale: number }) => ({ width: 600 * scale, height: 800 * scale }),
		render: jest.fn(() => ({ promise: Promise.resolve() })),
		getTextContent: async () => ({ items: [], styles: {} }),
		getAnnotations: async () => [],
	};
	const loadingTask = {
		destroyed: false,
		promise: Promise.resolve({ numPages: PAGES, getPage: async () => page }),
		destroy: jest.fn(async () => {
			loadingTask.destroyed = true;
		}),
	};
	const pdfjs = {
		getDocument: () => loadingTask,
		TextLayer: class {
			render = async () => {};
		},
	};
	jest.mocked(resolveFrontendModule).mockReturnValue((async () => pdfjs) as never);

	const pageRefs = Array.from({ length: PAGES }, (_, index) => {
		const canvas = document.createElement("canvas");
		canvas.setAttribute("data-page-num", String(index + 1));
		return { canvas, textLayer: document.createElement("div"), annotationLayer: document.createElement("div") };
	});
	const file = { arrayBuffer: async () => new ArrayBuffer(1) } as File;
	const renderer = new PDFRenderer(file, { container: document.createElement("div"), pageRefs });

	return { renderer, page, loadingTask, pageRefs };
};

const rendered = async () => {
	const context = setup();
	await context.renderer.loadDocument();
	await context.renderer.render();
	return { ...context, observer: ObserverStub.instances.at(-1) };
};

beforeAll(() => {
	global.IntersectionObserver = ObserverStub as unknown as typeof IntersectionObserver;
	jest.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({} as never);
});

afterEach(() => {
	ObserverStub.instances = [];
});

describe("closing a PDF preview", () => {
	test("disconnects the lazy-loading observer once, however many times it is closed", async () => {
		const { renderer, observer } = await rendered();

		await renderer.destroy();
		await renderer.destroy();

		expect(observer.disconnect).toHaveBeenCalledTimes(1);
	});

	test("frees the pixel buffer of every page canvas", async () => {
		const { renderer, pageRefs } = await rendered();
		expect(pageRefs[0].canvas.width).toBeGreaterThan(0);

		await renderer.destroy();

		for (const { canvas } of pageRefs) expect([canvas.width, canvas.height]).toEqual([0, 0]);
	});

	test("destroys the document once, however many times it is closed", async () => {
		const { renderer, loadingTask } = await rendered();

		await renderer.destroy();
		await renderer.destroy();

		expect(renderer.destroyed).toBe(true);
		expect(loadingTask.destroy).toHaveBeenCalledTimes(1);
	});

	test("draws nothing when a page scrolls into view after closing", async () => {
		const { renderer, page, pageRefs, observer } = await rendered();
		page.render.mockClear();

		await renderer.destroy();
		observer.callback(
			[{ isIntersecting: true, target: pageRefs[3].canvas }] as unknown as IntersectionObserverEntry[],
			observer as unknown as IntersectionObserver,
		);
		await flush();

		expect(page.render).not.toHaveBeenCalled();
	});

	test("a render still running when the preview closes sets up no observer", async () => {
		const { renderer } = setup();
		await renderer.loadDocument();

		const rendering = renderer.render();
		await renderer.destroy();
		await rendering;

		expect(ObserverStub.instances).toHaveLength(0);
	});
});
