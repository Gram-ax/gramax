import { convertToH264, remuxToMp4 } from "@ext/markdown/elements/video/edit/logic/media/videoMedia";

export interface VideoWorkerRequest {
	mode: "remux" | "convert";
	file: File;
}

export type VideoWorkerMessage =
	| { type: "progress"; progress: number }
	| { type: "done"; file: File | null }
	| { type: "failed"; message: string; stack?: string };

declare const self: Worker;

const post = (message: VideoWorkerMessage) => self.postMessage(message);

const answer = ({ mode, file }: VideoWorkerRequest) =>
	mode === "remux" ? remuxToMp4(file) : convertToH264(file, (progress) => post({ type: "progress", progress }));

self.addEventListener("message", async ({ data }: MessageEvent<VideoWorkerRequest>) => {
	try {
		post({ type: "done", file: await answer(data) });
	} catch (error) {
		const { message, stack } = error instanceof Error ? error : new Error(String(error));
		post({ type: "failed", message, stack });
	}
});
