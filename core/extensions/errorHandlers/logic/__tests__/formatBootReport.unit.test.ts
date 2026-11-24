import type { BootReport } from "../BootError";
import formatBootReport from "../formatBootReport";

const base: BootReport = {
	reference: "A3F09C21",
	reason: "network",
	stage: "download",
	durations: { download: 8420 },
	downloaded: 612_000,
	downloadTotal: 8_402_808,
	output: [],
	attempt: 2,
	userAgent: "Mozilla/5.0 (iPhone)",
	deviceMemory: 4,
	hardwareConcurrency: 6,
};

describe("formatBootReport", () => {
	test("opens with the reference a person can quote to support", () => {
		expect(formatBootReport(base).split("\n")[0]).toBe("Reference: A3F09C21");
	});

	test("says which version of the app failed, when it is known", () => {
		expect(formatBootReport({ ...base, version: "2026.10.1-abc" })).toContain("\nVersion: 2026.10.1-abc\nBrowser:");
		expect(formatBootReport(base)).not.toContain("Version:");
	});

	test("says how much was downloaded and how much is left", () => {
		expect(formatBootReport(base)).toContain("Downloaded: 598 KB of 8.0 MB, 7.4 MB left");
	});

	test("says the download is complete instead of counting zero left", () => {
		expect(formatBootReport({ ...base, downloaded: 8_402_808 })).toContain("Downloaded: 8.0 MB, complete\n");
	});

	test("gives only what was downloaded when the size is unknown", () => {
		expect(formatBootReport({ ...base, downloadTotal: undefined })).toContain("Downloaded: 598 KB\n");
	});

	test("lists each stage with its time in milliseconds", () => {
		const text = formatBootReport({ ...base, durations: { download: 4210, compile: 180, threads: 950 } });
		expect(text).toContain("Timings:\n  download: 4210 ms\n  compile: 180 ms\n  thread start: 950 ms");
	});

	test("prints the error the way a runtime does, without repeating its first line", () => {
		const error = {
			name: "TypeError",
			message: "Load failed",
			stack: "TypeError: Load failed\n    at fetch (a.js:1:1)",
		};
		expect(formatBootReport({ ...base, error })).toContain(
			"Error:\nTypeError: Load failed\n    at fetch (a.js:1:1)",
		);
	});

	test("heads a stack that does not start with the message", () => {
		const error = { name: "RuntimeError", message: "unreachable", stack: "    at wasm-function[5728]" };
		expect(formatBootReport({ ...base, error })).toContain("RuntimeError: unreachable\n    at wasm-function[5728]");
	});

	test("says how long nothing happened when the load stalled", () => {
		const text = formatBootReport({ ...base, reason: "stalled", stage: "storage", stalledAfterMs: 30_000 });
		expect(text).toContain("Stage: storage mount (no progress for 30000 ms)");
	});

	test("carries the module output and the device", () => {
		const text = formatBootReport({ ...base, output: ["Aborted(OOM)"] });
		expect(text).toContain("Module output:\n  Aborted(OOM)");
		expect(text).toContain("Device: 4 GB memory, 6 cores");
	});

	test("leaves out what is empty", () => {
		const text = formatBootReport({ ...base, durations: {}, deviceMemory: undefined });
		expect(text).not.toContain("Timings:");
		expect(text).not.toContain("Error:");
		expect(text).not.toContain("Module output:");
		expect(text).toContain("Device: 6 cores");
	});
});
