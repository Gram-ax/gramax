import type { ShareProgressButtonView } from "@components/Layouts/CatalogLayout/RightNavigation/SharePopover/components/ShareProgressButton";
import type { ExportTarget } from "@components/Layouts/CatalogLayout/RightNavigation/SharePopover/model/exportChoice";
import type {
	ExportFileFormat,
	ExportLevel,
} from "@components/Layouts/CatalogLayout/RightNavigation/SharePopover/model/sharePopoverPreferences";
import ArticleViewService from "@core-ui/ContextServices/views/articleView/ArticleViewService";
import type { ExportParams } from "@ext/export/ExportParams";
import type { UnsupportedElements } from "@ext/import/model/UnsupportedElements";
import t from "@ext/localization/locale/translate";
import type PrintView from "@ext/print/components/PrintView";
import { startPdfPrint } from "@ext/print/components/startPdfPrint";
import { createPdfFileSaver } from "@ext/print/components/usePdfFile";
import {
	downloadDocxFile,
	findUnsupportedDocxElements,
	resolveDocxFileName,
} from "@ext/wordExport/components/docxDownload";
import { toast } from "@ui-kit/Toast";
import { create } from "zustand";

const DONE_RESET_MS = 2500;

export type ShareExportJob = {
	catalogName: string;
	format: ExportFileFormat;
	level: ExportLevel;
	target: ExportTarget;
};

export type ShareExportDeps = {
	apiUrlCreator: Parameters<typeof PrintView>[0]["apiUrlCreator"];
	catalog: Parameters<typeof PrintView>[0]["catalogProps"];
	isBufferPlatform: boolean;
};

type UnsupportedDocxState = {
	elements: UnsupportedElements[];
	params: ExportParams;
	job: ShareExportJob;
	deps: ShareExportDeps;
};

interface ShareExportState {
	view: ShareProgressButtonView;
	progress: number;
	canCancel: boolean;
	activeJob: ShareExportJob | null;
	unsupported: UnsupportedDocxState | null;
	start: (job: ShareExportJob, deps: ShareExportDeps, params?: ExportParams) => Promise<void>;
	continueWithUnsupported: () => void;
	dismissUnsupported: () => void;
	cancel: () => void;
	cancelPdfIfActive: () => void;
}

const initialState = {
	view: "idle" as ShareProgressButtonView,
	progress: 0,
	canCancel: false,
	activeJob: null as ShareExportJob | null,
	unsupported: null as UnsupportedDocxState | null,
};

let doneTimer: ReturnType<typeof setTimeout> | undefined;
let cancelFn: (() => unknown) | undefined;
let forceCancelPdfFn: (() => void) | undefined;
let runId = 0;

const clearRuntime = () => {
	clearTimeout(doneTimer);
	doneTimer = undefined;
	cancelFn = undefined;
	forceCancelPdfFn = undefined;
};

export const useShareExportStore = create<ShareExportState>((set, get) => {
	const isCurrent = (id: number) => id === runId;

	const setCancel = (id: number, fn?: () => unknown) => {
		if (!isCurrent(id)) return;
		cancelFn = fn;
		set({ canCancel: Boolean(fn) });
	};

	const resetRun = (id: number) => {
		if (!isCurrent(id)) return;
		clearRuntime();
		set({ view: "idle", progress: 0, canCancel: false, activeJob: null });
	};

	const finishRun = (id: number) => {
		if (!isCurrent(id)) return;
		clearRuntime();
		set({ view: "done", progress: 100, canCancel: false, activeJob: null });
		doneTimer = setTimeout(() => {
			if (!isCurrent(id)) return;
			doneTimer = undefined;
			set({ view: "idle", progress: 0 });
		}, DONE_RESET_MS);
	};

	const runExport = async (job: ShareExportJob, work: (id: number) => Promise<void>) => {
		if (get().view === "progress") return;
		clearRuntime();
		const id = ++runId;
		set({ view: "progress", progress: 0, canCancel: false, activeJob: job, unsupported: null });
		try {
			await work(id);
		} catch {
			if (!isCurrent(id)) return;
			resetRun(id);
			if (job.format === "pdf" || job.format === "docx") {
				toast(t(job.format === "pdf" ? "export.pdf.error.message" : "export.docx.process"), {
					status: "error",
				});
			}
		}
	};

	const runDocxDownload = async (id: number, job: ShareExportJob, deps: ShareExportDeps, params: ExportParams) => {
		const controller = new AbortController();
		setCancel(id, () => controller.abort());
		set({ progress: 10 });
		const ok = await downloadDocxFile(
			{
				apiUrlCreator: deps.apiUrlCreator,
				isBufferPlatform: deps.isBufferPlatform,
				fileName: resolveDocxFileName(job.target.title, job.target.fileName),
				isCategory: job.target.isCategory,
				itemRefPath: job.target.itemRefPath ?? "",
			},
			params,
			controller.signal,
		);
		if (!isCurrent(id)) return;
		if (ok) finishRun(id);
		else resetRun(id);
	};

	const runDocxExport = async (id: number, job: ShareExportJob, deps: ShareExportDeps, params: ExportParams) => {
		const controller = new AbortController();
		setCancel(id, () => controller.abort());
		const elements = await findUnsupportedDocxElements(
			{
				apiUrlCreator: deps.apiUrlCreator,
				isCategory: job.target.isCategory,
				itemRefPath: job.target.itemRefPath ?? "",
			},
			controller.signal,
		);
		if (!isCurrent(id)) return;
		if (elements?.length === 0) return runDocxDownload(id, job, deps, params);
		resetRun(id);
		if (elements) set({ unsupported: { elements, params, job, deps } });
	};

	const runZipExport = async (id: number, job: ShareExportJob) => {
		const controller = new AbortController();
		setCancel(id, () => controller.abort());
		const downloaded = await window.debug.zip(job.catalogName, {
			signal: controller.signal,
			onProgress: (percent) => {
				if (isCurrent(id)) set({ progress: percent });
			},
		});
		if (!isCurrent(id)) return;
		if (downloaded && !controller.signal.aborted) finishRun(id);
		else resetRun(id);
	};

	const runPdfExport = async (id: number, job: ShareExportJob, deps: ShareExportDeps, params: ExportParams) => {
		const pdfFile = createPdfFileSaver(job.target.title);
		const destination = pdfFile ? await pdfFile.chooseDestination(() => void get().start(job, deps, params)) : null;
		if (!isCurrent(id)) return;
		if (pdfFile && !destination) {
			resetRun(id);
			return;
		}
		const controller = new AbortController();
		let isPrinting = false;
		const forceStop = () => {
			controller.abort();
			ArticleViewService.setDefaultBottomView();
		};
		forceCancelPdfFn = forceStop;
		setCancel(id, () => {
			if (isPrinting) return false;
			forceStop();
		});
		await startPdfPrint({
			apiUrlCreator: deps.apiUrlCreator,
			catalogProps: deps.catalog,
			signal: controller.signal,
			isCategory: job.target.isCategory,
			itemPath: job.target.itemRefPath ?? "",
			params,
			onComplete: () => {
				ArticleViewService.setDefaultBottomView();
				if (!isCurrent(id)) return;
				// The browser print dialog does not tell whether the user saved or cancelled.
				if (destination) {
					pdfFile?.showSaved(destination);
					finishRun(id);
				} else resetRun(id);
			},
			onError: () => {
				ArticleViewService.setDefaultBottomView();
				if (!isCurrent(id)) return;
				resetRun(id);
				toast(t("export.pdf.error.message"), { status: "error" });
			},
			onProgress: (value) => {
				if (!isCurrent(id)) return;
				if (value.stage === "cancelled") {
					resetRun(id);
					return;
				}
				// Pagination is over and the print dialog or the file save takes it from here; keep the cancel button visible until finish as a no-op.
				if (value.stage === "printing") isPrinting = true;
				set({ progress: Math.ceil((value.ratio ?? 0) * 100) });
			},
			print: destination ? () => pdfFile.save(destination) : undefined,
		});
	};

	return {
		...initialState,
		start: (job, deps, params) =>
			runExport(job, (id) => {
				if (job.format === "zip") return runZipExport(id, job);
				if (!params) {
					resetRun(id);
					return Promise.resolve();
				}
				if (job.format === "docx") return runDocxExport(id, job, deps, params);
				return runPdfExport(id, job, deps, params);
			}),
		continueWithUnsupported: () => {
			const pending = get().unsupported;
			if (!pending) return;
			set({ unsupported: null });
			void runExport(pending.job, (id) => runDocxDownload(id, pending.job, pending.deps, pending.params));
		},
		dismissUnsupported: () => set({ unsupported: null }),
		cancel: () => {
			const stop = cancelFn;
			if (!stop || stop() === false) return;
			runId++;
			clearRuntime();
			set({ view: "idle", progress: 0, canCancel: false, activeJob: null });
		},
		cancelPdfIfActive: () => {
			if (get().activeJob?.format !== "pdf" || get().view !== "progress") return;
			const forceStop = forceCancelPdfFn;
			runId++;
			clearRuntime();
			forceStop?.();
			set({ view: "idle", progress: 0, canCancel: false, activeJob: null });
		},
	};
});

export const resetShareExportStore = () => {
	runId++;
	clearRuntime();
	useShareExportStore.setState(initialState);
};
