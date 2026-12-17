/** biome-ignore-all lint/suspicious/noExplicitAny: idc */
import { getConfig } from "@app/config/AppConfig";
import { dispatchRemoteProgress, onRustWasmCallback } from "@app/resolveModule/rustcall/wasm";
import BootError, { type BootStage } from "@ext/errorHandlers/logic/BootError";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import { bootLogLevel } from "@ext/loggers/diagnostics/logic/sessionDiagnostics";
import { addEvent, handleWasmSpans, Level, traced } from "@ext/loggers/opentelemetry";
import { levelRank } from "@ext/loggers/opentelemetry/span";
import setWorkerProxy from "../../../src/logic/setWorkerProxy";
import wasmMeta from "../dist/gramax-wasm.meta.json";
import {
	type BootEvent,
	BootTracker,
	type BootTrackerReport,
	prepareBrowserStorage,
	storageRefusalReport,
	toBootErrorInfo,
	toWorkerErrorInfo,
} from "./boot";

const STALL_AFTER_MS = 30_000;

const notSupported = () => new DefaultError(undefined, undefined, { errorCode: "wasmNotSupported" });
const notHttps = () => new DefaultError(undefined, undefined, { errorCode: "notHttps" });

const environment = () => ({
	version: getConfig().buildVersion ?? undefined,
	userAgent: navigator.userAgent,
	deviceMemory: (navigator as any).deviceMemory,
	hardwareConcurrency: navigator.hardwareConcurrency,
});

const toBootError = (report: BootTrackerReport, attempt: number, cause?: Error) =>
	new BootError({ ...report, attempt, ...environment() }, cause);

const assertSupported = () => {
	const supported =
		typeof window !== "undefined" &&
		typeof window.navigator.storage?.getDirectory === "function" &&
		window.SharedArrayBuffer &&
		window.WebAssembly &&
		window.Worker;
	if (!supported) throw notSupported();
};

const assertHttps = () => {
	if (!window.isSecureContext || !window.crossOriginIsolated) throw notHttps();
};

const assertStorage = async () => {
	try {
		await prepareBrowserStorage(window, (error) => {
			const { name, message } = toBootErrorInfo(error);
			addEvent("storage-persistence-unavailable", Level.Important, { name, message });
		});
	} catch (error) {
		throw toBootError(storageRefusalReport(error), 1, error as Error);
	}
};

const routeWorkerMessages = (worker: Worker) => {
	worker.addEventListener("message", (ev) => {
		if (ev.data.type === "call") onRustWasmCallback(ev);
		if (ev.data.type === "remote-progress") dispatchRemoteProgress(ev.data.data);
		if (ev.data.type === "otel") void handleWasmSpans(ev.data.spans);
	});
};

type StartedWorker = { worker: Worker; durations: Partial<Record<BootStage, number>> };

const startWorker = (attempt: number): Promise<StartedWorker> =>
	new Promise((resolve, reject) => {
		const worker = new Worker(new URL("./wasm.worker.ts", import.meta.url), { type: "module" });
		const tracker = new BootTracker(
			(report) => {
				worker.terminate();
				reject(toBootError(report, attempt));
			},
			STALL_AFTER_MS,
			// Bytes are counted after decompression, so the total is the module's own size, not the Content-Length.
			wasmMeta.bytes,
		);

		worker.onerror = (ev) => tracker.fail(toWorkerErrorInfo(ev));
		routeWorkerMessages(worker);
		worker.addEventListener("message", (ev) => {
			if (ev.data.type === "boot") tracker.handle(ev.data as BootEvent);
			if (ev.data.type !== "ready") return;
			resolve({ worker, durations: tracker.complete() });
		});
	});

// Only an interrupted download is worth repeating: the rest fails the same way again.
const startWorkerRetryingDownload = () =>
	startWorker(1).catch((error) => {
		if (error instanceof BootError && error.reason === "network") return startWorker(2);
		throw error;
	});

export const initWasm = (corsProxy: string) =>
	traced("wasm-boot", async () => {
		assertHttps();
		assertSupported();
		await assertStorage();

		const w = window as any;
		const { worker, durations } = await startWorkerRetryingDownload();
		for (const [stage, ms] of Object.entries(durations)) addEvent("stage", Level.Important, { stage, ms });
		w.wasm = worker;
		setWorkerProxy(corsProxy);
		w.wasm.postMessage({ type: "set-otel-level", rank: levelRank(bootLogLevel()) });
	});
