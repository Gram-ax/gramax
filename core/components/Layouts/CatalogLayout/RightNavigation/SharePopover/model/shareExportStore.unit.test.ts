import type ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import ArticleViewService from "@core-ui/ContextServices/views/articleView/ArticleViewService";
import type { ExportParams } from "@ext/export/ExportParams";
import type { UnsupportedElements } from "@ext/import/model/UnsupportedElements";
import { startPdfPrint } from "@ext/print/components/startPdfPrint";
import { createPdfFileSaver } from "@ext/print/components/usePdfFile";
import { downloadDocxFile, findUnsupportedDocxElements } from "@ext/wordExport/components/docxDownload";
import { toast } from "@ui-kit/Toast";
import {
	resetShareExportStore,
	type ShareExportDeps,
	type ShareExportJob,
	useShareExportStore,
} from "./shareExportStore";

jest.mock("@core-ui/ContextServices/views/articleView/ArticleViewService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM default mock marker
	__esModule: true,
	default: {
		setDefaultBottomView: jest.fn(),
	},
}));

jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM default mock marker
	__esModule: true,
	default: (key: string) => key,
}));

jest.mock("@ext/print/components/startPdfPrint", () => ({
	startPdfPrint: jest.fn(),
}));

jest.mock("@ext/print/components/usePdfFile", () => ({
	createPdfFileSaver: jest.fn(() => null),
}));

jest.mock("@ext/wordExport/components/docxDownload", () => ({
	findUnsupportedDocxElements: jest.fn(),
	downloadDocxFile: jest.fn(),
	resolveDocxFileName: (title: string, fallback: string) => `${title || fallback}.docx`,
}));

jest.mock("@ui-kit/Toast", () => ({
	toast: jest.fn(),
}));

const mockedStartPdfPrint = startPdfPrint as jest.MockedFunction<typeof startPdfPrint>;
const mockedCreatePdfFileSaver = createPdfFileSaver as jest.MockedFunction<typeof createPdfFileSaver>;
const mockedFindUnsupported = findUnsupportedDocxElements as jest.MockedFunction<typeof findUnsupportedDocxElements>;
const mockedDownloadDocx = downloadDocxFile as jest.MockedFunction<typeof downloadDocxFile>;
const mockedToast = toast as jest.MockedFunction<typeof toast>;
const mockedSetDefaultBottomView = ArticleViewService.setDefaultBottomView as jest.Mock;

const makeDeps = (): ShareExportDeps => ({
	apiUrlCreator: {} as ApiUrlCreator,
	catalog: { name: "docs", title: "Docs" } as ShareExportDeps["catalog"],
	isBufferPlatform: false,
});

const makeJob = (format: ShareExportJob["format"]): ShareExportJob => ({
	catalogName: "docs",
	format,
	level: "catalog",
	target: { fileName: "docs", isCategory: false, title: "Docs" },
});

const exportParams: ExportParams = {
	titlePage: false,
	tocPage: false,
	titleNumber: false,
};

const deferred = <T>() => {
	let resolve!: (value: T) => void;
	let reject!: (reason?: unknown) => void;
	const promise = new Promise<T>((res, rej) => {
		resolve = res;
		reject = rej;
	});
	return { promise, resolve, reject };
};

describe("shareExportStore", () => {
	const originalDebug = window.debug;
	let zipMock: jest.Mock;

	beforeEach(() => {
		jest.clearAllMocks();
		resetShareExportStore();
		mockedCreatePdfFileSaver.mockReturnValue(null);
		zipMock = jest.fn();
		window.debug = { ...(originalDebug ?? {}), zip: zipMock } as unknown as typeof window.debug;
	});

	afterEach(() => {
		resetShareExportStore();
		jest.useRealTimers();
		window.debug = originalDebug;
	});

	describe("ZIP export", () => {
		it("tracks progress, finishes, and returns to idle after the done timeout", async () => {
			jest.useFakeTimers();
			const run = deferred<boolean>();
			let onProgress: ((percent: number) => void) | undefined;
			zipMock.mockImplementation((_name, options) => {
				onProgress = options.onProgress;
				return run.promise;
			});

			const job = makeJob("zip");
			const startPromise = useShareExportStore.getState().start(job, makeDeps());

			expect(useShareExportStore.getState()).toMatchObject({
				view: "progress",
				progress: 0,
				canCancel: true,
				activeJob: job,
			});

			onProgress?.(45);
			expect(useShareExportStore.getState().progress).toBe(45);

			run.resolve(true);
			await startPromise;

			expect(useShareExportStore.getState()).toMatchObject({
				view: "done",
				progress: 100,
				canCancel: false,
				activeJob: null,
			});

			jest.advanceTimersByTime(2500);
			expect(useShareExportStore.getState()).toMatchObject({
				view: "idle",
				progress: 0,
			});
		});

		it("cancels a running export and ignores late updates from the aborted run", async () => {
			const run = deferred<boolean>();
			let capturedSignal: AbortSignal | undefined;
			let onProgress: ((percent: number) => void) | undefined;
			zipMock.mockImplementation((_name, options) => {
				capturedSignal = options.signal;
				onProgress = options.onProgress;
				return run.promise;
			});

			const startPromise = useShareExportStore.getState().start(makeJob("zip"), makeDeps());
			useShareExportStore.getState().cancel();

			expect(capturedSignal?.aborted).toBe(true);
			expect(useShareExportStore.getState()).toMatchObject({
				view: "idle",
				progress: 0,
				canCancel: false,
				activeJob: null,
			});

			// Late progress and resolution from the cancelled run must not affect store state
			onProgress?.(80);
			run.resolve(true);
			await startPromise;

			expect(useShareExportStore.getState()).toMatchObject({
				view: "idle",
				progress: 0,
				activeJob: null,
			});
		});

		it("cancels the previous completion timer when a new export starts", async () => {
			jest.useFakeTimers();
			zipMock.mockResolvedValueOnce(true);
			await useShareExportStore.getState().start(makeJob("zip"), makeDeps());
			expect(useShareExportStore.getState().view).toBe("done");

			const second = deferred<boolean>();
			let onProgress: ((percent: number) => void) | undefined;
			zipMock.mockImplementationOnce((_name, options) => {
				onProgress = options.onProgress;
				return second.promise;
			});

			const secondPromise = useShareExportStore.getState().start(makeJob("zip"), makeDeps());
			onProgress?.(40);
			jest.advanceTimersByTime(3000);

			expect(useShareExportStore.getState()).toMatchObject({
				view: "progress",
				progress: 40,
			});

			second.resolve(true);
			await secondPromise;
		});

		it("ignores concurrent start calls while an export is already running", async () => {
			const first = deferred<boolean>();
			zipMock.mockReturnValueOnce(first.promise);

			const p1 = useShareExportStore.getState().start(makeJob("zip"), makeDeps());
			const p2 = useShareExportStore.getState().start(makeJob("zip"), makeDeps());

			expect(zipMock).toHaveBeenCalledTimes(1);
			first.resolve(true);
			await Promise.all([p1, p2]);
		});
	});

	describe("DOCX export", () => {
		it("downloads immediately when there are no unsupported elements", async () => {
			mockedFindUnsupported.mockResolvedValueOnce([]);
			const download = deferred<boolean>();
			mockedDownloadDocx.mockReturnValueOnce(download.promise);

			const startPromise = useShareExportStore.getState().start(makeJob("docx"), makeDeps(), exportParams);
			await Promise.resolve();

			expect(useShareExportStore.getState()).toMatchObject({
				view: "progress",
				progress: 10,
				canCancel: true,
			});

			download.resolve(true);
			await startPromise;

			expect(useShareExportStore.getState()).toMatchObject({
				view: "done",
				progress: 100,
				activeJob: null,
			});
		});

		it("stores unsupported elements and downloads on continueWithUnsupported", async () => {
			const elements: UnsupportedElements[] = [{ article: { id: "a1", title: "A", link: "/a" }, elements: [] }];
			mockedFindUnsupported.mockResolvedValueOnce(elements);
			mockedDownloadDocx.mockResolvedValueOnce(true);

			const job = makeJob("docx");
			await useShareExportStore.getState().start(job, makeDeps(), exportParams);

			expect(useShareExportStore.getState()).toMatchObject({
				view: "idle",
				progress: 0,
				activeJob: null,
				unsupported: { elements, params: exportParams, job },
			});

			useShareExportStore.getState().continueWithUnsupported();
			await Promise.resolve();
			await Promise.resolve();

			expect(mockedDownloadDocx).toHaveBeenCalledTimes(1);
			expect(useShareExportStore.getState()).toMatchObject({
				view: "done",
				progress: 100,
				unsupported: null,
			});
		});

		it("clears unsupported state on dismissUnsupported", async () => {
			const elements: UnsupportedElements[] = [{ article: { id: "a1", title: "A", link: "/a" }, elements: [] }];
			mockedFindUnsupported.mockResolvedValueOnce(elements);

			await useShareExportStore.getState().start(makeJob("docx"), makeDeps(), exportParams);
			expect(useShareExportStore.getState().unsupported).not.toBeNull();

			useShareExportStore.getState().dismissUnsupported();
			expect(useShareExportStore.getState().unsupported).toBeNull();
		});

		it("shows an error toast and resets when DOCX export throws", async () => {
			mockedFindUnsupported.mockRejectedValueOnce(new Error("boom"));

			await useShareExportStore.getState().start(makeJob("docx"), makeDeps(), exportParams);

			expect(mockedToast).toHaveBeenCalledWith("export.docx.process", { status: "error" });
			expect(useShareExportStore.getState()).toMatchObject({
				view: "idle",
				progress: 0,
				activeJob: null,
			});
		});
	});

	describe("PDF export", () => {
		it("handles browser print lifecycle and ignores cancel during printing", async () => {
			let callbacks: Parameters<typeof startPdfPrint>[0] | undefined;
			mockedStartPdfPrint.mockImplementationOnce(async (opts) => {
				callbacks = opts;
			});

			const job = makeJob("pdf");
			await useShareExportStore.getState().start(job, makeDeps(), exportParams);

			expect(useShareExportStore.getState()).toMatchObject({
				view: "progress",
				canCancel: true,
				activeJob: job,
			});

			callbacks?.onProgress({ stage: "exporting", ratio: 0.42 });
			expect(useShareExportStore.getState().progress).toBe(42);

			callbacks?.onProgress({ stage: "printing", ratio: 1 });
			useShareExportStore.getState().cancel();
			expect(callbacks?.signal.aborted).toBe(false);
			expect(useShareExportStore.getState()).toMatchObject({
				view: "progress",
				progress: 100,
				canCancel: true,
			});

			callbacks?.onComplete();
			expect(mockedSetDefaultBottomView).toHaveBeenCalledTimes(1);
			expect(useShareExportStore.getState()).toMatchObject({
				view: "idle",
				progress: 0,
				activeJob: null,
			});
		});

		it("saves file and finishes on desktop when destination is chosen", async () => {
			const showSaved = jest.fn();
			const save = jest.fn().mockResolvedValue(undefined);
			mockedCreatePdfFileSaver.mockReturnValueOnce({
				chooseDestination: jest.fn().mockResolvedValue("/tmp/docs.pdf"),
				save,
				showSaved,
			});

			let callbacks: Parameters<typeof startPdfPrint>[0] | undefined;
			mockedStartPdfPrint.mockImplementationOnce(async (opts) => {
				callbacks = opts;
			});

			await useShareExportStore.getState().start(makeJob("pdf"), makeDeps(), exportParams);
			await callbacks?.print?.();
			expect(save).toHaveBeenCalledWith("/tmp/docs.pdf");

			callbacks?.onComplete();
			expect(showSaved).toHaveBeenCalledWith("/tmp/docs.pdf");
			expect(useShareExportStore.getState()).toMatchObject({
				view: "done",
				progress: 100,
				activeJob: null,
			});
		});

		it("resets without starting print when desktop destination dialog is cancelled", async () => {
			mockedCreatePdfFileSaver.mockReturnValueOnce({
				chooseDestination: jest.fn().mockResolvedValue(null),
				save: jest.fn(),
				showSaved: jest.fn(),
			});

			await useShareExportStore.getState().start(makeJob("pdf"), makeDeps(), exportParams);

			expect(mockedStartPdfPrint).not.toHaveBeenCalled();
			expect(useShareExportStore.getState()).toMatchObject({
				view: "idle",
				progress: 0,
				activeJob: null,
			});
		});

		it("force-cancels an active PDF export on cancelPdfIfActive even while printing", async () => {
			let callbacks: Parameters<typeof startPdfPrint>[0] | undefined;
			mockedStartPdfPrint.mockImplementationOnce(async (opts) => {
				callbacks = opts;
			});

			await useShareExportStore.getState().start(makeJob("pdf"), makeDeps(), exportParams);
			callbacks?.onProgress({ stage: "printing", ratio: 1 });

			useShareExportStore.getState().cancelPdfIfActive();

			expect(callbacks?.signal.aborted).toBe(true);
			expect(mockedSetDefaultBottomView).toHaveBeenCalledTimes(1);
			expect(useShareExportStore.getState()).toMatchObject({
				view: "idle",
				progress: 0,
				activeJob: null,
			});
		});

		it("does not cancel an active DOCX or ZIP export on cancelPdfIfActive", async () => {
			const run = deferred<boolean>();
			let capturedSignal: AbortSignal | undefined;
			zipMock.mockImplementationOnce((_name, options) => {
				capturedSignal = options.signal;
				return run.promise;
			});

			const startPromise = useShareExportStore.getState().start(makeJob("zip"), makeDeps());
			useShareExportStore.getState().cancelPdfIfActive();

			expect(capturedSignal?.aborted).toBe(false);
			expect(useShareExportStore.getState().view).toBe("progress");

			run.resolve(true);
			await startPromise;
		});

		it("tears down print view and shows error toast on PDF error", async () => {
			let callbacks: Parameters<typeof startPdfPrint>[0] | undefined;
			mockedStartPdfPrint.mockImplementationOnce(async (opts) => {
				callbacks = opts;
			});

			await useShareExportStore.getState().start(makeJob("pdf"), makeDeps(), exportParams);
			callbacks?.onError(new Error("print failed"));

			expect(mockedSetDefaultBottomView).toHaveBeenCalledTimes(1);
			expect(mockedToast).toHaveBeenCalledWith("export.pdf.error.message", { status: "error" });
			expect(useShareExportStore.getState()).toMatchObject({
				view: "idle",
				progress: 0,
				activeJob: null,
			});
		});
	});
});
