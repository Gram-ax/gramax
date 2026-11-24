import type { VideoSize } from "@ext/markdown/elements/video/logic/videoSize";
import { type SyntheticEvent, useCallback, useEffect } from "react";

export type OnVideoSize = (size: VideoSize | undefined) => void;

const useLoadedVideoSize = (onSize: OnVideoSize) => {
	useEffect(() => () => onSize(undefined), [onSize]);

	return useCallback(
		(event: SyntheticEvent<HTMLVideoElement>) => {
			const { videoWidth: width, videoHeight: height } = event.currentTarget;
			onSize(width && height ? { width, height } : undefined);
		},
		[onSize],
	);
};

export default useLoadedVideoSize;
