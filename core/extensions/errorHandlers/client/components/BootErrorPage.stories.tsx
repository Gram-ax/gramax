import BootErrorPage from "@ext/errorHandlers/client/components/BootErrorPage";
import BootError, { type BootReportInput } from "@ext/errorHandlers/logic/BootError";
import type { Meta, StoryObj } from "@storybook/react-vite";

/** The reason comes from `classifyBootFailure` (`js/boot.ts`); `initWasm` (`js/wasm.ts`) throws the report. */
const meta = {
	title: "core/extensions/errorHandlers/client/components/BootErrorPage",
	component: BootErrorPage,
	parameters: { layout: "fullscreen" },
	decorators: [
		(Story) => (
			<div className="h-screen">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof BootErrorPage>;

export default meta;
type Story = StoryObj<typeof meta>;

const WASM_BYTES = 8_402_808;

// The report as `wasm.ts` builds it: the tracker plus the attempt and the device.
const iphone: Pick<BootReportInput, "attempt" | "userAgent" | "hardwareConcurrency" | "output" | "downloadTotal"> = {
	attempt: 1,
	userAgent:
		"Mozilla/5.0 (iPhone; CPU iPhone OS 16_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Mobile/15E148 Safari/604.1",
	hardwareConcurrency: 6,
	output: [],
	downloadTotal: WASM_BYTES,
};

const story = (report: Omit<BootReportInput, keyof typeof iphone> & Partial<BootReportInput>): Story => ({
	args: { error: new BootError({ ...iphone, ...report }) },
});

/** The module download broke off, even after the retry. */
export const Network = story({
	reason: "network",
	stage: "download",
	attempt: 2,
	durations: { download: 8420 },
	downloaded: 612_000,
	error: {
		name: "TypeError",
		message: "Load failed",
		stack: "TypeError: Load failed\n    at instantiateWithProgress (wasm.worker.ts:88:25)",
	},
});

/** The browser did not allocate memory for the module. */
export const Memory = story({
	reason: "memory",
	stage: "download",
	durations: { download: 12 },
	downloaded: 0,
	error: {
		name: "RangeError",
		message: "Out of memory",
		stack: "RangeError: Out of memory\n    at new WebAssembly.Memory (<anonymous>)\n    at initMemory (gramax-wasm.js:1:4211)",
	},
});

/** OPFS refused: a private window, or site data blocked. */
export const Storage = story({
	reason: "storage",
	stage: "preflight",
	durations: {},
	downloaded: 0,
	downloadTotal: undefined,
	error: { name: "SecurityError", message: "The operation is insecure." },
});

/** A stage started and reported nothing for 30 seconds; here storage never mounted. */
export const Stalled = story({
	reason: "stalled",
	stage: "storage",
	stalledAfterMs: 30_000,
	durations: { download: 4210, compile: 180, threads: 950, storage: 30_012 },
	downloaded: WASM_BYTES,
});

/** Any other failure: the module crashed, its last output lines attached. */
export const Unknown = story({
	reason: "unknown",
	stage: "threads",
	durations: { download: 4210, compile: 180, threads: 950 },
	downloaded: WASM_BYTES,
	error: {
		name: "RuntimeError",
		message: "unreachable",
		stack: "RuntimeError: unreachable\n    at gramax-wasm.wasm:wasm-function[5728]:0x7a2803",
	},
	output: ["Aborted(RuntimeError: unreachable)"],
});
