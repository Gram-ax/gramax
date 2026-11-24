const MAX_CONCURRENT_LOADS = 6;
const LOAD_TIMEOUT_MS = 15_000;
let active = 0;
const waiting: (() => void)[] = [];

const abortError = () => new DOMException("Widget load aborted", "AbortError");

const acquireSlot = (signal?: AbortSignal) =>
	new Promise<void>((resolve, reject) => {
		if (signal?.aborted) return reject(abortError());
		const start = () => {
			signal?.removeEventListener("abort", leave);
			active++;
			resolve();
		};
		const leave = () => {
			waiting.splice(waiting.indexOf(start), 1);
			reject(abortError());
		};
		if (active < MAX_CONCURRENT_LOADS) return start();
		waiting.push(start);
		signal?.addEventListener("abort", leave, { once: true });
	});

const releaseSlot = () => {
	active--;
	waiting.shift()?.();
};

/** The deadline starts with the request: a long queue on a slow link is not a failed widget. */
export const widgetRequest = async <T>(load: (signal: AbortSignal) => Promise<T>, signal?: AbortSignal): Promise<T> => {
	await acquireSlot(signal);
	const controller = new AbortController();
	let rejectAborted: (error: DOMException) => void;
	// Settles the load even when its transport ignores cancellation.
	const aborted = new Promise<never>((_resolve, reject) => {
		rejectAborted = reject;
	});
	const abort = () => {
		controller.abort();
		rejectAborted(abortError());
	};
	signal?.addEventListener("abort", abort, { once: true });
	if (signal?.aborted) abort();
	const timer = setTimeout(abort, LOAD_TIMEOUT_MS);
	try {
		return await Promise.race([load(controller.signal), aborted]);
	} finally {
		clearTimeout(timer);
		signal?.removeEventListener("abort", abort);
		releaseSlot();
	}
};
