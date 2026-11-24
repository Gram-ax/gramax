export interface VideoSize {
	width: number;
	height: number;
}

export interface VideoSizeAttrs {
	width: string | null;
	height: string | null;
}

export const NO_VIDEO_SIZE: VideoSizeAttrs = { width: null, height: null };

export const toVideoSizeAttrs = (size: VideoSize | null): VideoSizeAttrs =>
	size ? { width: `${size.width}px`, height: `${size.height}px` } : NO_VIDEO_SIZE;

export const parseVideoSize = (width: string | null, height: string | null) => {
	const size = { width: Number.parseFloat(width ?? ""), height: Number.parseFloat(height ?? "") };
	return size.width > 0 && size.height > 0 ? size : null;
};

export const videoAspectRatio = (size: VideoSize | null) => (size ? size.width / size.height : undefined);

export const videoBoxAspectRatio = (size: VideoSize | null) => (size ? `${size.width} / ${size.height}` : "16 / 9");
