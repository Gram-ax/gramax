import * as appConfig from "@app/config/AppConfig";
import * as rustcallWasm from "@app/resolveModule/rustcall/wasm";
import * as bootError from "@ext/errorHandlers/logic/BootError";
import * as defaultError from "@ext/errorHandlers/logic/DefaultError";
import * as sessionDiagnostics from "@ext/loggers/diagnostics/logic/sessionDiagnostics";
import * as opentelemetry from "@ext/loggers/opentelemetry";
import * as opentelemetrySpan from "@ext/loggers/opentelemetry/span";
import { AsyncContextManager } from "@ext/loggers/opentelemetry/web/AsyncContextManager";
import * as asyncContext from "@ext/loggers/opentelemetry/web/asyncContext";
import { context, trace } from "@opentelemetry/api";
import { BasicTracerProvider, InMemorySpanExporter, SimpleSpanProcessor } from "@opentelemetry/sdk-trace-base";
import fs from "fs";
import path from "path";
import ts from "typescript";
import { restoreContextAfterAwait } from "../../../../../../scripts/plugins/asyncContextPlugin";
import * as setWorkerProxy from "../../../../src/logic/setWorkerProxy";
import wasmMeta from "../../dist/gramax-wasm.meta.json";
import * as boot from "../boot";

const WASM_PATH = path.resolve(__dirname, "../wasm.ts");
// Captured before `AsyncContextManager.enable()` patches `setTimeout`, so worker messages run in a clean macrotask.
const nativeSetTimeout = globalThis.setTimeout;

const MODULE_DEPS: Record<string, unknown> = {
	"@app/config/AppConfig": appConfig,
	"@app/resolveModule/rustcall/wasm": rustcallWasm,
	"@ext/errorHandlers/logic/BootError": bootError,
	"@ext/errorHandlers/logic/DefaultError": defaultError,
	"@ext/loggers/diagnostics/logic/sessionDiagnostics": {
		...sessionDiagnostics,
		bootLogLevel: () => opentelemetry.Level.Important,
	},
	"@ext/loggers/opentelemetry": opentelemetry,
	"@ext/loggers/opentelemetry/span": opentelemetrySpan,
	"@ext/loggers/opentelemetry/web/asyncContext": asyncContext,
	"../../../src/logic/setWorkerProxy": setWorkerProxy,
	"../dist/gramax-wasm.meta.json": wasmMeta,
	"./boot": boot,
};

/** Loads `wasm.ts` through the same `asyncContextPlugin` rewrite that Vite applies to the web build. */
const loadWasmModule = (): { initWasm: (corsProxy: string) => Promise<void> } => {
	const source = fs.readFileSync(WASM_PATH, "utf-8");
	const esnext = ts.transpileModule(source, {
		compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.ESNext },
		fileName: WASM_PATH,
	}).outputText;

	const transformed = restoreContextAfterAwait(esnext, WASM_PATH);
	if (!transformed) throw new Error("asyncContextPlugin did not transform wasm.ts");

	const cjs = ts.transpileModule(transformed.code.replaceAll("import.meta.url", JSON.stringify("file:///wasm.ts")), {
		compilerOptions: {
			target: ts.ScriptTarget.ES2023,
			module: ts.ModuleKind.CommonJS,
			esModuleInterop: true,
		},
		fileName: WASM_PATH,
	}).outputText;

	const module = { exports: {} as Record<string, unknown> };
	const localRequire = (specifier: string) => {
		if (specifier in MODULE_DEPS) return MODULE_DEPS[specifier];
		throw new Error(`Unexpected import in wasm.ts: ${specifier}`);
	};
	new Function("exports", "require", "module", cjs)(module.exports, localRequire, module);
	return module.exports as { initWasm: (corsProxy: string) => Promise<void> };
};

class FakeWorker extends EventTarget {
	readonly posted: unknown[] = [];
	terminated = false;
	onerror: ((ev: ErrorEvent) => void) | null = null;

	postMessage(data: unknown) {
		this.posted.push(data);
	}

	terminate() {
		this.terminated = true;
	}

	/** Delivers a worker message in a fresh task outside `AsyncContextManager`, as browsers do. */
	emitMessage(data: unknown): Promise<void> {
		return new Promise((resolve) => {
			nativeSetTimeout(() => {
				this.dispatchEvent(new MessageEvent("message", { data }));
				resolve();
			}, 0);
		});
	}
}

describe("initWasm", () => {
	const exporter = new InMemorySpanExporter();
	const provider = new BasicTracerProvider({ spanProcessors: [new SimpleSpanProcessor(exporter)] });
	const manager = new AsyncContextManager();
	const { initWasm } = loadWasmModule();

	let savedOtel: typeof globalThis.otel;
	let savedWorker: typeof window.Worker;
	let savedSharedArrayBuffer: typeof window.SharedArrayBuffer;
	let savedWebAssembly: typeof window.WebAssembly;
	let savedStorage: StorageManager | undefined;
	let savedSecureContext: PropertyDescriptor | undefined;
	let savedCrossOriginIsolated: PropertyDescriptor | undefined;
	let workers: FakeWorker[];
	let nowSpy: jest.SpyInstance<number, []>;
	let now = 1000;

	const flushMicrotasks = () => new Promise<void>((resolve) => nativeSetTimeout(resolve, 0));

	beforeAll(() => {
		savedOtel = globalThis.otel;
		context.setGlobalContextManager(manager.enable());
		trace.setGlobalTracerProvider(provider);
		globalThis.otel = {
			traceApi: trace,
			tracerApi: provider.getTracer("test"),
			bufferedSpanProcessor: undefined as never,
			registered: true,
			logLevel: opentelemetry.Level.Important,
		};
	});

	afterAll(() => {
		globalThis.otel = savedOtel;
		context.disable();
		manager.disable();
	});

	beforeEach(() => {
		exporter.reset();
		workers = [];
		now = 1000;
		nowSpy = jest.spyOn(Date, "now").mockImplementation(() => now);

		savedWorker = window.Worker;
		savedSharedArrayBuffer = window.SharedArrayBuffer;
		savedWebAssembly = window.WebAssembly;
		savedStorage = window.navigator.storage;
		savedSecureContext = Object.getOwnPropertyDescriptor(window, "isSecureContext");
		savedCrossOriginIsolated = Object.getOwnPropertyDescriptor(window, "crossOriginIsolated");

		Object.defineProperty(window, "isSecureContext", { value: true, configurable: true });
		Object.defineProperty(window, "crossOriginIsolated", { value: true, configurable: true });
		Object.defineProperty(window.navigator, "storage", {
			value: {
				getDirectory: jest.fn().mockResolvedValue({}),
				persisted: jest.fn().mockResolvedValue(true),
				persist: jest.fn().mockResolvedValue(true),
			},
			configurable: true,
		});
		window.SharedArrayBuffer = (globalThis.SharedArrayBuffer ?? (() => {})) as typeof SharedArrayBuffer;
		window.WebAssembly = (globalThis.WebAssembly ?? {}) as typeof WebAssembly;
		window.Worker = class extends FakeWorker {
			constructor() {
				super();
				workers.push(this);
			}
		} as unknown as typeof Worker;
	});

	afterEach(() => {
		nowSpy.mockRestore();
		window.Worker = savedWorker;
		window.SharedArrayBuffer = savedSharedArrayBuffer;
		window.WebAssembly = savedWebAssembly;
		Object.defineProperty(window.navigator, "storage", { value: savedStorage, configurable: true });
		if (savedSecureContext) Object.defineProperty(window, "isSecureContext", savedSecureContext);
		if (savedCrossOriginIsolated) Object.defineProperty(window, "crossOriginIsolated", savedCrossOriginIsolated);
		delete (window as unknown as { wasm?: unknown }).wasm;
	});

	test("records stage events on the wasm-boot span under AsyncContextManager", async () => {
		const bootPromise = initWasm("https://proxy.example");
		await flushMicrotasks();

		expect(workers).toHaveLength(1);
		const worker = workers[0];

		now += 400;
		await worker.emitMessage({ type: "boot", event: "download-progress", loaded: wasmMeta.bytes });
		await worker.emitMessage({ type: "boot", event: "downloaded" });
		now += 150;
		await worker.emitMessage({ type: "boot", event: "instantiated" });
		now += 250;
		await worker.emitMessage({ type: "boot", event: "started" });
		now += 100;
		await worker.emitMessage({ type: "boot", event: "mounted" });
		now += 20;
		await worker.emitMessage({ type: "ready" });

		await bootPromise;

		const bootSpan = exporter.getFinishedSpans().find((s) => s.name === "wasm-boot");
		expect(bootSpan).toBeDefined();

		const stageEvents = bootSpan?.events
			.filter((e) => e.name === "stage")
			.map((e) => ({ stage: e.attributes?.stage, ms: e.attributes?.ms, level: e.attributes?.level }));

		expect(stageEvents).toEqual([
			{ stage: "download", ms: 400, level: opentelemetry.Level.Important },
			{ stage: "compile", ms: 150, level: opentelemetry.Level.Important },
			{ stage: "threads", ms: 250, level: opentelemetry.Level.Important },
			{ stage: "storage", ms: 100, level: opentelemetry.Level.Important },
			{ stage: "ready", ms: 20, level: opentelemetry.Level.Important },
		]);
		expect(worker.posted).toEqual([
			{ type: "set-proxy", corsProxy: "https://proxy.example" },
			{ type: "set-otel-level", rank: opentelemetrySpan.levelRank(opentelemetry.Level.Important) },
		]);
	});

	test("records stage events from the winning attempt after a download retry", async () => {
		const bootPromise = initWasm("https://proxy.example");
		await flushMicrotasks();

		expect(workers).toHaveLength(1);
		const first = workers[0];

		now += 500;
		await first.emitMessage({ type: "boot", event: "download-progress", loaded: 100 });
		await first.emitMessage({
			type: "boot",
			event: "failed",
			error: { name: "TypeError", message: "Load failed" },
			output: [],
		});
		await flushMicrotasks();

		expect(first.terminated).toBe(true);
		expect(workers).toHaveLength(2);
		const second = workers[1];

		now += 300;
		await second.emitMessage({ type: "boot", event: "download-progress", loaded: wasmMeta.bytes });
		await second.emitMessage({ type: "boot", event: "downloaded" });
		now += 80;
		await second.emitMessage({ type: "boot", event: "instantiated" });
		now += 120;
		await second.emitMessage({ type: "boot", event: "started" });
		now += 60;
		await second.emitMessage({ type: "boot", event: "mounted" });
		now += 10;
		await second.emitMessage({ type: "ready" });

		await bootPromise;

		const bootSpan = exporter.getFinishedSpans().find((s) => s.name === "wasm-boot");
		const stageEvents = bootSpan?.events
			.filter((e) => e.name === "stage")
			.map((e) => ({ stage: e.attributes?.stage, ms: e.attributes?.ms }));

		expect(stageEvents).toEqual([
			{ stage: "download", ms: 300 },
			{ stage: "compile", ms: 80 },
			{ stage: "threads", ms: 120 },
			{ stage: "storage", ms: 60 },
			{ stage: "ready", ms: 10 },
		]);
		expect((window as unknown as { wasm?: unknown }).wasm).toBe(second);
	});
});
