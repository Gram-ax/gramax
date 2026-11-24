import type { Browser, CDPSession, Page, Worker } from "@playwright/test";
import { execFileSync } from "child_process";

const MB = 1024 * 1024;
const mb = (bytes: number | undefined) => (bytes === undefined ? undefined : Math.round((bytes / MB) * 10) / 10);

/**
 * What the browser runs, named after the bundle a context was loaded from.
 *
 * The production build hashes file names (`wasm.worker-<hash>.js`), so the match is on the stem.
 * Order matters: the wasm module's own pthreads load `gramax-wasm-<hash>.js`, which is not the
 * worker that owns the module.
 */
const CONTEXT_NAMES: [RegExp, string][] = [
	[/wasm\.worker/, "wasm"],
	[/gramax-wasm/, "wasm-pthread"],
	[/search|modulith|chatSearch/i, "search"],
	[/resourceParse/, "resource-parse"],
	[/excel/i, "excel"],
	[/editor\.worker|json\.worker|css\.worker|html\.worker|ts\.worker/, "monaco"],
];

const contextName = (url: string | undefined, scope: string | undefined) => {
	if (scope === "Window" || !url) return scope === "Window" ? "page" : (scope ?? "other");
	return CONTEXT_NAMES.find(([re]) => re.test(url))?.[1] ?? `worker:${url.split("/").pop()}`;
};

type UasmBreakdown = {
	bytes: number;
	attribution: { url?: string; scope?: string }[];
	types: string[];
};

export type MemorySnapshot = {
	step: string;
	/** Resident memory of the renderer that hosts the page and all its workers. */
	rendererMB: number;
	gpuMB: number;
	browserMB: number;
	/** `performance.memory` of the page before a collection: what the tab holds right now. */
	pageHeapMB: number;
	/** The same after a forced collection: what is actually retained. */
	pageHeapRetainedMB: number;
	/** `measureUserAgentSpecificMemory()` total and by context, after the collection it forces. */
	uasmMB: number | undefined;
	uasmByContext: Record<string, number>;
	uasmByType: Record<string, number>;
	/** `WebAssembly.Memory` of the wasm worker: grows to its peak and never shrinks. */
	wasmMemoryMB: number | undefined;
	workers: string[];
	domNodes: number;
	jsEventListeners: number;
	documents: number;
};

const rss = (pids: number[]): Map<number, number> => {
	const out = new Map<number, number>();
	if (!pids.length || process.platform === "win32") return out;
	const text = execFileSync("ps", ["-o", "pid=,rss=", "-p", pids.join(",")], { encoding: "utf8" });
	for (const line of text.trim().split("\n")) {
		const [pid, kb] = line.trim().split(/\s+/).map(Number);
		if (pid) out.set(pid, kb * 1024);
	}
	return out;
};

type ProcessInfo = { type: string; id: number; cpuTime: number };

/**
 * A worker parked in `Atomics.wait` (pthreads, the OPFS proxy) never runs an evaluate, and the call
 * then waits forever; such a worker is skipped rather than allowed to hang the measurement.
 */
const WORKER_CALL_MS = 2000;

const withinWorkerCall = <T>(call: Promise<T>): Promise<T | undefined> =>
	Promise.race([
		call.catch(() => undefined),
		new Promise<undefined>((resolve) => setTimeout(() => resolve(undefined), WORKER_CALL_MS)),
	]);

/**
 * Collects memory figures for one page from every side that can see them.
 *
 * Needs Chromium launched as the `web-memory` project does, with `--js-flags=--expose-gc` (a `gc()` in the page and in every worker),
 * `--enable-precise-memory-info` (`performance.memory` otherwise comes rounded to buckets) and
 * `--enable-blink-features=ForceEagerMeasureMemory` (otherwise `measureUserAgentSpecificMemory`
 * waits for the next natural collection, up to 20 s).
 */
export class MemoryProbe {
	private constructor(
		private _page: Page,
		private _pageSession: CDPSession,
		private _browserSession: CDPSession,
	) {}

	static async attach(browser: Browser, page: Page): Promise<MemoryProbe> {
		const pageSession = await page.context().newCDPSession(page);
		await pageSession.send("Performance.enable");
		const browserSession = await browser.newBrowserCDPSession();
		return new MemoryProbe(page, pageSession, browserSession);
	}

	private _workers(): Worker[] {
		return this._page.workers();
	}

	private async _wasmMemory(): Promise<number | undefined> {
		for (const worker of this._workers()) {
			if (!/wasm\.worker/.test(worker.url())) continue;
			return await withinWorkerCall(
				worker.evaluate(() => {
					const wasm = (
						self as unknown as { wasm?: { wasmMemory?: WebAssembly.Memory; HEAPU8?: Uint8Array } }
					).wasm;
					return wasm?.wasmMemory?.buffer.byteLength ?? wasm?.HEAPU8?.buffer.byteLength;
				}),
			);
		}
		return undefined;
	}

	/** A full collection in the page and in every worker except the pthreads, which sit in `Atomics.wait`. */
	async collectGarbage(): Promise<void> {
		await this._pageSession.send("HeapProfiler.collectGarbage").catch(() => undefined);
		await this._page.evaluate(() => (globalThis as { gc?: () => void }).gc?.());
		for (const worker of this._workers()) {
			if (contextName(worker.url(), "DedicatedWorkerGlobalScope") === "wasm-pthread") continue;
			await withinWorkerCall(worker.evaluate(() => (globalThis as { gc?: () => void }).gc?.()));
		}
	}

	private async _pageHeap(): Promise<number> {
		return await this._page.evaluate(
			() => (performance as unknown as { memory: { usedJSHeapSize: number } }).memory.usedJSHeapSize,
		);
	}

	private async _processes(): Promise<{ renderer: number; gpu: number; browser: number }> {
		const { processInfo } = (await this._browserSession.send("SystemInfo.getProcessInfo")) as unknown as {
			processInfo: ProcessInfo[];
		};
		const sizes = rss(processInfo.map((p) => p.id));
		const of = (type: string) => processInfo.filter((p) => p.type === type).map((p) => sizes.get(p.id) ?? 0);
		// One page is open, so the largest renderer is the one hosting it; Chromium may keep a spare.
		return {
			renderer: Math.max(0, ...of("renderer")),
			gpu: Math.max(0, ...of("GPU")),
			browser: Math.max(0, ...of("browser")),
		};
	}

	/** Undefined where the browser refuses the call (Playwright's headless shell). */
	private async _uasm(): Promise<{ bytes: number; breakdown: UasmBreakdown[] } | undefined> {
		return await this._page.evaluate(async () => {
			try {
				const result = await (
					performance as unknown as {
						measureUserAgentSpecificMemory: () => Promise<{ bytes: number; breakdown: UasmBreakdown[] }>;
					}
				).measureUserAgentSpecificMemory();
				return { bytes: result.bytes, breakdown: result.breakdown };
			} catch {
				return undefined;
			}
		});
	}

	/**
	 * `detailed` adds the per-context breakdown. It costs a minute: the parked pthreads never answer
	 * `measureUserAgentSpecificMemory`, so every call runs into the browser's 60 s timeout.
	 */
	async snapshot(step: string, { detailed = false } = {}): Promise<MemorySnapshot> {
		const processes = await this._processes();
		const pageHeap = await this._pageHeap();
		const wasmMemory = await this._wasmMemory();

		await this.collectGarbage();

		const pageHeapRetained = await this._pageHeap();
		const uasm = detailed ? await this._uasm() : undefined;
		const dom = (await this._pageSession.send("Memory.getDOMCounters" as never)) as unknown as {
			documents: number;
			nodes: number;
			jsEventListeners: number;
		};

		const byContext: Record<string, number> = {};
		const byType: Record<string, number> = {};
		for (const entry of uasm?.breakdown ?? []) {
			if (!entry.bytes) continue;
			const names = entry.attribution.length
				? entry.attribution.map((a) => contextName(a.url, a.scope))
				: ["shared"];
			for (const name of new Set(names)) byContext[name] = (byContext[name] ?? 0) + entry.bytes / names.length;
			for (const type of entry.types.length ? entry.types : ["unknown"])
				byType[type] = (byType[type] ?? 0) + entry.bytes / Math.max(1, entry.types.length);
		}

		const round = (record: Record<string, number>) =>
			Object.fromEntries(Object.entries(record).map(([k, v]) => [k, mb(v)!]));

		return {
			step,
			rendererMB: mb(processes.renderer)!,
			gpuMB: mb(processes.gpu)!,
			browserMB: mb(processes.browser)!,
			pageHeapMB: mb(pageHeap)!,
			pageHeapRetainedMB: mb(pageHeapRetained)!,
			uasmMB: mb(uasm?.bytes),
			uasmByContext: round(byContext),
			uasmByType: round(byType),
			wasmMemoryMB: mb(wasmMemory),
			workers: this._workers().map((w) => contextName(w.url(), "DedicatedWorkerGlobalScope")),
			domNodes: dom.nodes,
			jsEventListeners: dom.jsEventListeners,
			documents: dom.documents,
		};
	}

	async detach(): Promise<void> {
		await this._pageSession.detach().catch(() => undefined);
		await this._browserSession.detach().catch(() => undefined);
	}
}
