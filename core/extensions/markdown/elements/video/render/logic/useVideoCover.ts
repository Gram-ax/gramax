import { useGetResource } from "@core-ui/ContextServices/ResourceService/hooks/useGetResource";
import useObjectUrl from "@core-ui/hooks/useObjectUrl";
import { usePlatform } from "@core-ui/hooks/usePlatform";
import { resolveFileKind } from "@core-ui/utils/resolveFileKind";
import { isCatalogCoverPath } from "@ext/markdown/elements/video/logic/isCatalogVideoPath";
import { useEffect, useState } from "react";

export interface VideoCover {
	url: string | null;
	hasCover: boolean;
}

const useResourceCover = (cover: string | null, reads: boolean, isPrint: boolean) => {
	const { url, setBlob, clear } = useObjectUrl();
	const [failedCover, setFailedCover] = useState<string | null>(null);

	useGetResource(
		(buffer, error) => {
			if (error || !buffer?.length) {
				clear();
				setFailedCover(cover);
				return;
			}
			setBlob(new Blob([buffer], { type: resolveFileKind(buffer) }));
			setFailedCover(null);
		},
		cover ?? "",
		undefined,
		true,
		isPrint,
		!reads,
	);

	return { url: reads ? url : null, failed: reads && failedCover === cover };
};

const useImageLoad = (src: string | null) => {
	const [settled, setSettled] = useState<{ src: string; loaded: boolean } | null>(null);

	useEffect(() => {
		if (!src) return;
		const image = new Image();
		image.onload = () => setSettled({ src, loaded: true });
		image.onerror = () => setSettled({ src, loaded: false });
		image.src = src;
		return () => {
			image.onload = null;
			image.onerror = null;
		};
	}, [src]);

	const current = settled?.src === src ? settled : null;
	return { loaded: !!current?.loaded, failed: !!current && !current.loaded };
};

const useVideoCover = (cover: string | null, coverSrc: string | null, isPrint = false): VideoCover => {
	const { isStatic, isStaticCli } = usePlatform();
	const isCover = isCatalogCoverPath(cover);
	const readsResource = isCover && !coverSrc && !isStatic && !isStaticCli;
	const resource = useResourceCover(cover, readsResource, isPrint);
	const candidate = isCover ? (coverSrc ?? resource.url) : null;
	const image = useImageLoad(isPrint ? null : candidate);

	if (!isCover || (!coverSrc && !readsResource)) return { url: null, hasCover: false };
	if (isPrint) return { url: candidate, hasCover: true };
	return { url: image.loaded ? candidate : null, hasCover: !resource.failed && !image.failed };
};

export default useVideoCover;
