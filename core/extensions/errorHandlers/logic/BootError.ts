import DefaultError from "./DefaultError";

export type BootFailureReason = "network" | "memory" | "storage" | "stalled" | "unknown";

/** `preflight` is the browser check before the module is fetched; the rest are the load itself, in order. */
export type BootStage = "preflight" | "download" | "compile" | "threads" | "storage" | "ready";

export type BootErrorInfo = { name: string; message: string; stack?: string };

export type BootReport = {
	/** What a person quotes to support: first line of the copied record, and a field on the Bugsnag event. */
	reference: string;
	reason: BootFailureReason;
	stage: BootStage;
	/** Set when nothing happened for this long, rather than something failing. */
	stalledAfterMs?: number;
	durations: Partial<Record<BootStage, number>>;
	downloaded: number;
	downloadTotal?: number;
	error?: BootErrorInfo;
	/** The module's last lines of stdout and stderr: `abort()` and Rust panics end up there. */
	output: string[];
	attempt: number;
	/** Build version of the app that failed to start. */
	version?: string;
	userAgent: string;
	deviceMemory?: number;
	hardwareConcurrency: number;
};

/** What the code that detects the failure knows; `BootError` adds the reference. */
export type BootReportInput = Omit<BootReport, "reference">;

/** Eight hex digits: short enough to read out over the phone, enough to tell apart reports of one day. */
const newReference = () =>
	Array.from(crypto.getRandomValues(new Uint8Array(4)), (byte) => byte.toString(16).padStart(2, "0"))
		.join("")
		.toUpperCase();

/**
 * The app failed before it started. Unlike other DefaultErrors it is always reported: nobody reaches the
 * diagnostics upload from a page that never loaded.
 */
export default class BootError extends DefaultError {
	readonly report: BootReport;

	constructor(report: BootReportInput, cause?: Error) {
		const reference = newReference();
		// The reference is in the message too, so a plain text search in Bugsnag finds it.
		super(`app boot failed: ${report.reason} [${reference}]`, cause, { errorCode: "boot" });
		this.report = { ...report, reference };
	}

	get reference(): string {
		return this.report.reference;
	}

	get reason(): BootFailureReason {
		return this.report.reason;
	}
}
