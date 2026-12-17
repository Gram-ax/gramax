import Path from "@core/FileProvider/Path/Path";
import { isLikelyLfsPointer, LFS_POINTER_MAX_SIZE } from "@core/GitLfs/logic/isLikelyLfsPointer";
import FetchService from "@core-ui/ApiServices/FetchService";
import Method from "@core-ui/ApiServices/Types/Method";
import MimeTypes from "@core-ui/ApiServices/Types/MimeTypes";
import ResourceService from "@core-ui/ContextServices/ResourceService/ResourceService";
import {
	type ResourceVideoStream,
	useResourceStore,
} from "@core-ui/ContextServices/ResourceService/store/ResourceStore.provider";
import WorkspaceService from "@core-ui/ContextServices/Workspace";
import { useApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import { useCatalogPropsStore } from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";
import { videoFileMovesDone } from "@ext/markdown/elements/video/edit/logic/videoFileQueue";
import { takeAddedVideo, videoFileKey } from "@ext/markdown/elements/video/logic/addedVideoFiles";
import { videoMime } from "@ext/markdown/elements/video/logic/videoFormats";
import { cacheVideoSource, getCachedVideoSource } from "@ext/markdown/elements/video/render/logic/videoSourceCache";
import type { VideoSource } from "@ext/media/model/VideoSource";
import { useMemo } from "react";

export interface ResolvedVideoSource {
	source: VideoSource;
	fromCache: boolean;
	stream?: ResourceVideoStream;
}

export interface CatalogVideoRequests {
	key: string;
	getUrl: (signal: AbortSignal) => Promise<ResolvedVideoSource>;
	download: (signal: AbortSignal) => Promise<Blob>;
	addedFile: () => File | null;
}

const fetchCommand = (url: Parameters<typeof FetchService.fetch>[0], signal: AbortSignal) =>
	FetchService.fetch(url, undefined, MimeTypes.text, Method.POST, false, undefined, signal);

const useCatalogVideoRequests = (path: string): CatalogVideoRequests => {
	const resources = ResourceService.value;
	const { id, provider } = resources;
	const embedded = resources.isEmbedded ? resources : null;
	const apiUrlCreator = useApiUrlCreator();
	const articleScope = useResourceStore((state) => state.articleScope);
	const articleCatalog = useResourceStore((state) => state.articleCatalog);
	const currentCatalog = useCatalogPropsStore((state) => state.data?.name);
	const catalogName = articleCatalog ?? currentCatalog;
	const workspacePath = WorkspaceService.current()?.path;

	const { articlePath, catalogName: hostCatalogName } = apiUrlCreator;

	// biome-ignore lint/correctness/useExhaustiveDependencies: apiUrlCreator makes the same links while these two hold
	return useMemo(() => {
		const article = { provider, articleId: id, articlePath };
		const key = [workspacePath, catalogName, articleScope, videoFileKey(article, path)].join("\n");
		const mime = videoMime(new Path(path).extension);

		const getUrl = async (signal: AbortSignal): Promise<ResolvedVideoSource> => {
			if (embedded) {
				const stream = embedded.videoStream?.(path);
				if (stream) return { source: { kind: "file", url: stream.url }, fromCache: false, stream };
				const url = embedded.videoDownloadUrl(path);
				const source: VideoSource = !url
					? { kind: "unavailable" }
					: url.startsWith("data:")
						? { kind: "file", url }
						: { kind: "download" };
				return { source, fromCache: false };
			}
			// A pasted block mounts while its file is still being taken out of the trash: asked earlier, it is missing.
			await videoFileMovesDone(article, path);
			const cached = getCachedVideoSource(key);
			if (cached) return { source: cached, fromCache: true };
			const url = apiUrlCreator.getVideoUrl(path, catalogName, id, provider, articleScope);
			const res = await fetchCommand(url, signal);
			if (!res.ok) return { source: { kind: "unavailable" }, fromCache: false };
			const source: VideoSource = await res.json();
			cacheVideoSource(key, source);
			return { source, fromCache: false };
		};

		const download = async (signal: AbortSignal): Promise<Blob> => {
			if (embedded) {
				const { buffer, error } = await embedded.getResource(path, { signal });
				if (error || !buffer?.length) throw error ?? new Error(`video ${path}: resource unavailable`);
				return new Blob([new Uint8Array(buffer)], { type: mime });
			}
			const url = apiUrlCreator.getArticleResource(path, undefined, catalogName, id, provider, articleScope);
			const res = await fetchCommand(url, signal);
			if (!res.ok) throw new Error(`video ${path}: resource answered ${res.status}`);
			// The web editor answers in-process with the raw buffer instead of a Blob.
			const body: Blob | Uint8Array = await res.blob();
			const blob = body instanceof Blob ? body.slice(0, body.size, mime) : new Blob([body], { type: mime });
			if (blob.size <= LFS_POINTER_MAX_SIZE && isLikelyLfsPointer(Buffer.from(await blob.arrayBuffer())))
				throw new Error(`video ${path}: the LFS object is not available`);
			return blob;
		};

		let added: File | null = null;
		const addedFile = () => {
			added ??= takeAddedVideo(article, path);
			return added;
		};

		return { key, getUrl, download, addedFile };
	}, [workspacePath, articlePath, hostCatalogName, catalogName, articleScope, provider, id, path, embedded]);
};

export default useCatalogVideoRequests;
