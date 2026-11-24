import { traced } from "@ext/loggers/opentelemetry";
import { useCallback, useEffect, useRef, useState } from "react";

export type VideoConversionState =
	| { kind: "idle" }
	| { kind: "running"; progress: number }
	| { kind: "unavailable" }
	| { kind: "failed" };

export const percentOf = (progress: number) => Math.floor(Math.min(1, Math.max(0, progress)) * 100);

const convertedUnlessStopped = async (
	file: File,
	onProgress: (progress: number) => void,
	signal: AbortSignal,
): Promise<File | null | "stopped"> => {
	const { convertVideoInWorker } = await import("@ext/markdown/elements/video/edit/logic/media/videoWorkerClient");
	try {
		return await convertVideoInWorker(file, onProgress, signal);
	} catch (error) {
		if (signal.aborted) return "stopped";
		throw error;
	}
};

const useVideoConversion = (file: File, onConverted: (converted: File) => void) => {
	const [state, setState] = useState<VideoConversionState>({ kind: "idle" });
	const controllerRef = useRef<AbortController>(null);

	useEffect(() => () => controllerRef.current?.abort(), []);

	const showProgress = useCallback((progress: number) => {
		setState((current) =>
			current.kind === "running" && percentOf(current.progress) === percentOf(progress)
				? current
				: { kind: "running", progress },
		);
	}, []);

	const start = useCallback(async () => {
		const controller = new AbortController();
		controllerRef.current = controller;
		setState({ kind: "running", progress: 0 });
		try {
			const converted = await traced("video-convert", { omitResult: true }, () =>
				convertedUnlessStopped(file, showProgress, controller.signal),
			);
			if (converted === "stopped") return;
			if (converted) onConverted(converted);
			else setState({ kind: "unavailable" });
		} catch {
			if (!controller.signal.aborted) setState({ kind: "failed" });
		}
	}, [file, onConverted, showProgress]);

	const stop = useCallback(() => {
		controllerRef.current?.abort();
		setState({ kind: "idle" });
	}, []);

	return { state, start, stop };
};

export default useVideoConversion;
