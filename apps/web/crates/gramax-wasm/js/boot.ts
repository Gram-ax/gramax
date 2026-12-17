import type { BootErrorInfo, BootFailureReason, BootReportInput, BootStage } from "@ext/errorHandlers/logic/BootError";

/** What the wasm worker (and `main` inside it) reports about loading, posted as `{ type: "boot", ...event }`. */
export type BootEvent =
	| { event: "download-progress"; loaded: number }
	| { event: "downloaded" }
	| { event: "instantiated" }
	| { event: "started" }
	| { event: "mounted" }
	| { event: "failed"; error: BootErrorInfo; output: string[] };

/** What the tracker knows; the page adds the attempt and the device. */
export type BootTrackerReport = Omit<
	BootReportInput,
	"attempt" | "userAgent" | "deviceMemory" | "hardwareConcurrency" | "version"
>;

/** The name of the error for a server that answered, but not with the module. Not a broken connection. */
export const HTTP_ERROR_NAME = "HttpError";

const NEXT_STAGE: Partial<Record<BootEvent["event"], BootStage>> = {
	downloaded: "compile",
	instantiated: "threads",
	started: "storage",
	mounted: "ready",
};

export const classifyBootFailure = ({
	stage,
	stalled,
	incomplete,
	error,
}: {
	stage: BootStage;
	stalled: boolean;
	/** Fewer bytes arrived than the module has: a cut download fails compilation, not the fetch. */
	incomplete: boolean;
	error?: BootErrorInfo;
}): BootFailureReason => {
	if (error?.name === "RangeError") return "memory";
	// The server answered: asking again, or advising to check the connection, would not help.
	if (error?.name === HTTP_ERROR_NAME) return "unknown";
	if (stage === "download" || incomplete) return "network";
	if (stalled) return "stalled";
	if (stage === "storage") return "storage";
	return "unknown";
};

export const toBootErrorInfo = (error: unknown): BootErrorInfo => {
	if (error instanceof Error) return { name: error.name, message: error.message, stack: error.stack };
	return { name: "Error", message: String(error) };
};

export const storageRefusalReport = (error: unknown): BootTrackerReport => ({
	reason: "storage",
	stage: "preflight",
	durations: {},
	downloaded: 0,
	error: toBootErrorInfo(error),
	output: [],
});

export const prepareBrowserStorage = async (
	page: Pick<Window, "navigator" | "localStorage">,
	onPersistenceError: (error: unknown) => void,
) => {
	page.localStorage.key(0);
	const { storage } = page.navigator;
	await storage.getDirectory();

	// Storage can work without a guarantee that it survives eviction.
	try {
		if (!(await storage.persisted())) await storage.persist();
	} catch (error) {
		onPersistenceError(error);
	}
};

const httpError = (problem: string) => {
	const error = new Error(`wasm download failed: ${problem}`);
	error.name = HTTP_ERROR_NAME;
	return error;
};

/** The module's bytes, or an `HttpError` for a response that cannot be it: an error status, or the SPA fallback page. */
export const moduleBody = ({ ok, status, body, headers }: Pick<Response, "ok" | "status" | "body" | "headers">) => {
	if (!ok) throw httpError(`HTTP ${status}`);
	const contentType = headers.get("content-type") ?? "";
	if (contentType.startsWith("text/html"))
		throw httpError(`HTTP ${status}, got ${contentType} instead of the module`);
	if (!body) throw httpError(`HTTP ${status}, empty body`);
	return body;
};

const ERROR_NAME_IN_MESSAGE = /^(?:Uncaught )?(\w*Error)\b/;

/**
 * `Worker.onerror` gets an `ErrorEvent` whose `error` is `null` across contexts, so the name that
 * `classifyBootFailure` needs survives only as the head of the message: "Uncaught RangeError: Out of memory"
 * is how a pthread that could not start reaches the page.
 */
export const toWorkerErrorInfo = (ev: Pick<ErrorEvent, "message" | "error">): BootErrorInfo => {
	const message = ev.message || ev.error?.message || "worker failed to load";
	const name =
		(typeof ev.error?.name === "string" && ev.error.name) ||
		ERROR_NAME_IN_MESSAGE.exec(ev.message ?? "")?.[1] ||
		"WorkerError";
	return { name, message, stack: typeof ev.error?.stack === "string" ? ev.error.stack : undefined };
};

/**
 * Follows one load attempt. It waits as long as something happens — bytes arrive or the stage changes — and
 * fails as `stalled` only after `stallAfterMs` of silence, so a slow network is never mistaken for a hang.
 */
export class BootTracker {
	private _stage: BootStage = "download";
	private _stageStartedAt: number;
	private _lastActivityAt: number;
	private _durations: Partial<Record<BootStage, number>> = {};
	private _downloaded = 0;
	private _watchdog: ReturnType<typeof setInterval>;
	private _settled = false;

	constructor(
		private readonly _onFailure: (report: BootTrackerReport) => void,
		private readonly _stallAfterMs: number,
		private readonly _downloadTotal: number,
		private readonly _now: () => number = Date.now,
	) {
		this._stageStartedAt = this._lastActivityAt = this._now();
		this._watchdog = setInterval(() => this._checkStall(), Math.min(1000, this._stallAfterMs));
	}

	handle(event: BootEvent): void {
		if (this._settled) return;
		this._lastActivityAt = this._now();

		if (event.event === "download-progress") {
			this._downloaded = event.loaded;
			return;
		}
		if (event.event === "failed") {
			this._fail({ stalled: false, error: event.error, output: event.output });
			return;
		}

		const next = NEXT_STAGE[event.event];
		if (next) this._enter(next);
	}

	/** The worker is up; returns how long each stage took. */
	complete(): Partial<Record<BootStage, number>> {
		this._enter("ready");
		this._settle();
		return this._durations;
	}

	fail(error: BootErrorInfo): void {
		this._fail({ stalled: false, error, output: [] });
	}

	private _enter(stage: BootStage) {
		const now = this._now();
		this._durations[this._stage] = now - this._stageStartedAt;
		this._stage = stage;
		this._stageStartedAt = now;
	}

	private _checkStall() {
		if (this._now() - this._lastActivityAt < this._stallAfterMs) return;
		this._fail({ stalled: true, output: [] });
	}

	private _fail({ stalled, error, output }: { stalled: boolean; error?: BootErrorInfo; output: string[] }) {
		if (this._settled) return;
		this._durations[this._stage] = this._now() - this._stageStartedAt;
		this._settle();
		this._onFailure({
			reason: classifyBootFailure({
				stage: this._stage,
				stalled,
				incomplete: this._downloaded < this._downloadTotal,
				error,
			}),
			stage: this._stage,
			stalledAfterMs: stalled ? this._stallAfterMs : undefined,
			durations: this._durations,
			downloaded: this._downloaded,
			downloadTotal: this._downloadTotal,
			error,
			output,
		});
	}

	private _settle() {
		this._settled = true;
		clearInterval(this._watchdog);
	}
}
