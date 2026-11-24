import { useEffect, useState } from "react";

const SNAPSHOT_QUALITY = 0.85;

// A cross-origin frame without CORS taints the canvas, and `toBlob` throws then.
const snapshotFrame = (video: HTMLVideoElement): Promise<Blob | null> =>
	new Promise<Blob | null>((resolve) => {
		const canvas = document.createElement("canvas");
		canvas.width = video.videoWidth;
		canvas.height = video.videoHeight;
		const context = canvas.getContext("2d");
		if (!context || !canvas.width || !canvas.height) return resolve(null);
		context.drawImage(video, 0, 0);
		canvas.toBlob(resolve, "image/jpeg", SNAPSHOT_QUALITY);
	}).catch(() => null);

const useFrameSnapshot = (video: HTMLVideoElement, taken: boolean): string | null => {
	const [url, setUrl] = useState<string | null>(null);

	useEffect(() => {
		if (!taken) return;
		let current: string | null = null;
		let released = false;
		void snapshotFrame(video).then((blob) => {
			if (!blob || released) return;
			current = URL.createObjectURL(blob);
			setUrl(current);
		});
		return () => {
			released = true;
			if (current) URL.revokeObjectURL(current);
			setUrl(null);
		};
	}, [video, taken]);

	return url;
};

export default useFrameSnapshot;
