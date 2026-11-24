import type {
	VideoWorkerMessage,
	VideoWorkerRequest,
} from "@ext/markdown/elements/video/edit/logic/media/video.worker";

const failureOf = ({ message, stack }: { message: string; stack?: string }) =>
	Object.assign(new Error(message), stack ? { stack } : {});

const toMp4InWorker = (request: VideoWorkerRequest, signal: AbortSignal, onProgress?: (progress: number) => void) =>
	new Promise<File | null>((resolve, reject) => {
		if (signal.aborted) return reject(signal.reason);
		const worker = new Worker(new URL("./video.worker.ts", import.meta.url), { type: "module" });
		const stop = (settle: () => void) => {
			worker.terminate();
			signal.removeEventListener("abort", abort);
			settle();
		};
		const abort = () => stop(() => reject(signal.reason));

		worker.onmessage = ({ data }: MessageEvent<VideoWorkerMessage>) => {
			if (data.type === "progress") onProgress?.(data.progress);
			else if (data.type === "done") stop(() => resolve(data.file));
			else stop(() => reject(failureOf(data)));
		};
		worker.onerror = (event) => stop(() => reject(new Error(event.message)));
		signal.addEventListener("abort", abort);
		worker.postMessage(request);
	});

export const convertVideoInWorker = (file: File, onProgress: (progress: number) => void, signal: AbortSignal) =>
	toMp4InWorker({ mode: "convert", file }, signal, onProgress);

export const remuxVideoInWorker = (file: File, signal: AbortSignal) => toMp4InWorker({ mode: "remux", file }, signal);
