import isCatalogVideoPath from "@ext/markdown/elements/video/logic/isCatalogVideoPath";
import {
	NO_VIDEO_SIZE,
	parseVideoSize,
	toVideoSizeAttrs,
	type VideoSize,
	videoAspectRatio,
} from "@ext/markdown/elements/video/logic/videoSize";
import type { Attrs, Node } from "prosemirror-model";
import { useCallback, useState } from "react";

const useVideoBlockSize = (node: Node) => {
	const [loaded, setLoaded] = useState<VideoSize>();
	const { path, width, height } = node.attrs;
	const isCatalogFile = isCatalogVideoPath(path);
	const stored = isCatalogFile ? parseVideoSize(width, height) : null;
	const missing = isCatalogFile && !stored ? loaded : undefined;

	const withSize = useCallback(
		(attributes: Attrs): Attrs => {
			if ("path" in attributes) return { ...NO_VIDEO_SIZE, ...attributes };
			return missing ? { ...attributes, ...toVideoSizeAttrs(missing) } : attributes;
		},
		[missing],
	);

	return { aspectRatio: videoAspectRatio(loaded ?? stored), onSize: setLoaded, withSize };
};

export default useVideoBlockSize;
