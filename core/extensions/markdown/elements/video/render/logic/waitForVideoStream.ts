export type StreamWait = "ready" | "expired" | "denied" | "download" | "unavailable";

type StreamStatus =
	| { state: "ready" }
	| { state: "preparing"; received: number; size: number }
	| { state: "error"; code: string };

const DOWNLOAD_CODES = new Set(["upstream", "range_unsupported"]);

const FAST_POLL_MS = 500;
const FAST_PHASE_MS = 5000;
const SLOW_POLL_MS = 2000;
const GIVE_UP_AFTER_MS = 10 * 60 * 1000;

type Disarm = () => void;

const until = (signal: AbortSignal, arm: (done: () => void) => Disarm) =>
	new Promise<void>((resolve, reject) => {
		if (signal.aborted) return reject(signal.reason);
		const onAbort = () => {
			disarm();
			reject(signal.reason);
		};
		const disarm = arm(() => {
			signal.removeEventListener("abort", onAbort);
			disarm();
			resolve();
		});
		signal.addEventListener("abort", onAbort, { once: true });
	});

const sleep = (ms: number, signal: AbortSignal) =>
	until(signal, (done) => {
		const timer = setTimeout(done, ms);
		return () => clearTimeout(timer);
	});

const pageShown = (signal: AbortSignal) =>
	until(signal, (done) => {
		const onChange = () => {
			if (!document.hidden) done();
		};
		document.addEventListener("visibilitychange", onChange);
		return () => document.removeEventListener("visibilitychange", onChange);
	});

const askStatus = async (statusUrl: string, signal: AbortSignal): Promise<Response | null> => {
	try {
		return await fetch(statusUrl, { signal, cache: "no-store" });
	} catch (error) {
		if (signal.aborted) throw error;
		return null;
	}
};

const waitForVideoStream = async (
	statusUrl: string,
	signal: AbortSignal,
	onProgress: (percent: number) => void,
): Promise<StreamWait> => {
	for (let waited = 0; waited < GIVE_UP_AFTER_MS; ) {
		if (document.hidden) await pageShown(signal);
		const response = await askStatus(statusUrl, signal);
		if (!response) return "unavailable";
		if (response.status === 410) return "expired";
		if (response.status === 403) return "denied";

		const status: StreamStatus | null = await response.json().catch(() => null);
		if (status?.state === "ready") return "ready";
		if (status?.state === "error" && DOWNLOAD_CODES.has(status.code)) return "download";
		if (status?.state !== "preparing") return "unavailable";
		onProgress(status.size ? Math.floor((status.received / status.size) * 100) : 0);

		const pause = waited < FAST_PHASE_MS ? FAST_POLL_MS : SLOW_POLL_MS;
		await sleep(pause, signal);
		waited += pause;
	}
	return "unavailable";
};

export default waitForVideoStream;
