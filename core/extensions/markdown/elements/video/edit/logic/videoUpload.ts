import { isVideoSizeLimited, MAX_FILE_SIZE } from "@core/Resource/assertMaxFileSize";
import type { ClientArticleProps, ClientCatalogProps, ClientItemRef } from "@core/SitePresenter/SitePresenter";
import type ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import FetchService from "@core-ui/ApiServices/FetchService";
import MimeTypes from "@core-ui/ApiServices/Types/MimeTypes";
import type { ResourceServiceType } from "@core-ui/ContextServices/ResourceService/ResourceService";
import isSameItemRef from "@core-ui/utils/isSameItemRef";
import { whenRenameSettled } from "@core-ui/utils/renameInFlight";
import type { ArticleProviderType } from "@ext/articleProvider/logic/ArticleProvider";
import t from "@ext/localization/locale/translate";
import { span, traced } from "@ext/loggers/opentelemetry";
import { trashArticleVideo } from "@ext/markdown/elements/video/edit/logic/followVideoFiles";
import { probeConversionSupport } from "@ext/markdown/elements/video/edit/logic/media/videoConversionSupport";
import { planVideo, type VideoProbe } from "@ext/markdown/elements/video/edit/logic/media/videoPlan";
import { extensionOf, isVideoUpload } from "@ext/markdown/elements/video/edit/logic/videoFile";
import {
	alertNotVideoFormat,
	alertVideoOutsideLfs,
	alertVideoOverLimit,
	alertVideoTooLargeToRead,
	askAboutVideoProblem,
} from "@ext/markdown/elements/video/edit/logic/videoUploadAlerts";
import { rememberAddedVideo, takeAddedVideo } from "@ext/markdown/elements/video/logic/addedVideoFiles";
import type { VideoSize } from "@ext/markdown/elements/video/logic/videoSize";
import NavigationEvents from "@ext/navigation/NavigationEvents";
import { toast } from "@ui-kit/Toast";

export interface VideoUploadTarget {
	embeddedResources?: Pick<ResourceServiceType, "setResource" | "deleteResource">;
	apiUrlCreator: ApiUrlCreator;
	fileName: string;
	/** The catalog article the files go next to; a provider's item is not renamed under an upload. */
	articleRef?: ClientItemRef;
	articleId?: string;
	provider?: ArticleProviderType;
	hasGitSource: boolean;
}

interface VideoUploadContext {
	apiUrlCreator: ApiUrlCreator;
	articleProps: Pick<ClientArticleProps, "fileName" | "ref">;
	resourceService: Pick<ResourceServiceType, "id" | "provider" | "isEmbedded" | "setResource" | "deleteResource">;
	catalogProps?: Pick<ClientCatalogProps, "sourceName">;
}

export const videoUploadTargetOf = ({
	apiUrlCreator,
	articleProps,
	resourceService,
	catalogProps,
}: VideoUploadContext): VideoUploadTarget => ({
	embeddedResources: resourceService.isEmbedded
		? { setResource: resourceService.setResource, deleteResource: resourceService.deleteResource }
		: undefined,
	apiUrlCreator,
	fileName: articleProps.fileName,
	articleRef: resourceService.provider ? undefined : articleProps.ref,
	articleId: resourceService.id,
	provider: resourceService.provider,
	hasGitSource: !!catalogProps?.sourceName,
});

/** Moves `target` with its article when a rename lands, until the returned stop: a file saved later goes there. */
export const followArticleRenames = (target: VideoUploadTarget): (() => void) => {
	if (!target.articleRef) return () => {};
	const token = NavigationEvents.on("item-rename", ({ from, patch }) => {
		if (!isSameItemRef(target.articleRef, from)) return;
		target.articleRef = patch.ref;
		target.fileName = patch.fileName;
		target.apiUrlCreator = target.apiUrlCreator.fromNewArticlePath(patch.ref.path);
	});
	return () => NavigationEvents.off(token);
};

export interface SavedVideo {
	path: string;
	lfs: boolean;
	size: VideoSize | null;
}

export interface ApprovedVideo {
	file: File;
	extension: string;
	size: VideoSize | null;
	remux: boolean;
}

const refusedOverLimit = async (file: File): Promise<boolean> => {
	if (!isVideoSizeLimited() || file.size <= MAX_FILE_SIZE) return false;
	await alertVideoOverLimit();
	return true;
};

const probeOrNull = async (file: File): Promise<VideoProbe | null> => {
	const { probeVideo } = await import("@ext/markdown/elements/video/edit/logic/media/videoMedia");
	try {
		return await probeVideo(file);
	} catch (error) {
		span()?.addEvent("probe-failed", { error: String(error) });
		return null;
	}
};

const approveConverted = async (converted: File, sourceSize: VideoSize | null): Promise<ApprovedVideo | null> => {
	const probe = await probeOrNull(converted);
	return { file: converted, extension: "mp4", size: probe?.size ?? sourceSize, remux: false };
};

const approve = async (file: File): Promise<ApprovedVideo | null> => {
	if (!isVideoUpload(file)) {
		await alertNotVideoFormat();
		return null;
	}
	if (await refusedOverLimit(file)) return null;
	const probe = await probeOrNull(file);
	const { problem, extension, remux } = planVideo(probe, extensionOf(file));
	const original = { file, extension, size: probe?.size ?? null, remux };
	if (!problem) return original;

	const conversionBlock = problem === "no-video" ? null : await probeConversionSupport(probe);
	span()?.addEvent("problem", { problem, conversionBlock: conversionBlock ?? "none" });
	const answer = await askAboutVideoProblem({ file, problem, conversionBlock });
	if (!answer) return null;
	return answer.kind === "upload" ? original : approveConverted(answer.file, original.size);
};

export const approveVideoFile = (file: File): Promise<ApprovedVideo | null> =>
	traced("video-approve", { omitResult: true }, () => approve(file));

const remuxedOrNull = async (file: File, signal: AbortSignal): Promise<File | null> => {
	const { remuxVideoInWorker } = await import("@ext/markdown/elements/video/edit/logic/media/videoWorkerClient");
	try {
		return await remuxVideoInWorker(file, signal);
	} catch (error) {
		if (!signal.aborted) span()?.recordException(error);
		return null;
	}
};

const remuxed = async (video: ApprovedVideo, signal: AbortSignal): Promise<ApprovedVideo> => {
	const mp4 = await remuxedOrNull(video.file, signal);
	if (!mp4) return video;
	const probe = await probeOrNull(mp4);
	return { file: mp4, extension: "mp4", size: probe?.size ?? video.size, remux: false };
};

// The MP4 is built in memory (videoMedia's BufferTarget), and a buffer past this can no longer double as it grows.
const REMUX_MAX_BYTES = 2 ** 30;

const prepared = (approved: ApprovedVideo, signal: AbortSignal): Promise<ApprovedVideo> | ApprovedVideo =>
	approved.remux && approved.file.size <= REMUX_MAX_BYTES ? remuxed(approved, signal) : approved;

const readUnlessAborted = (file: File, signal: AbortSignal): Promise<ArrayBuffer | null> =>
	new Promise((resolve, reject) => {
		const abort = () => resolve(null);
		if (signal.aborted) return abort();
		signal.addEventListener("abort", abort, { once: true });
		file.arrayBuffer()
			.then(resolve, reject)
			.finally(() => signal.removeEventListener("abort", abort));
	});

// Chromium reads no file past 2 GiB into memory and WebKit none past 4 GiB; an allocation that fails is a RangeError.
const isTooLargeToRead = (error: Error, file: File) =>
	error instanceof RangeError ||
	(error instanceof DOMException && error.name === "NotReadableError" && file.size > 2 ** 31);

const reportFailedSave = (error: Error, file: File) => {
	span()?.recordException(error);
	if (isTooLargeToRead(error, file)) {
		void alertVideoTooLargeToRead();
		return;
	}
	toast(t("file-upload-failed-one"), {
		status: "error",
		icon: "triangle-alert",
		size: "lg",
		description: file.name,
	});
};

const save = async (
	approved: ApprovedVideo,
	target: VideoUploadTarget,
	signal: AbortSignal,
): Promise<SavedVideo | null> => {
	const { file, extension, size } = await prepared(approved, signal);
	if (signal.aborted || (await refusedOverLimit(file))) return null;
	try {
		const bytes = await readUnlessAborted(file, signal);
		if (!bytes) return null;
		if (target.embeddedResources) {
			const path = await target.embeddedResources.setResource(
				`${target.fileName}.${extension}`,
				Buffer.from(bytes),
			);
			return { path, lfs: false, size };
		}
		// After the read, which takes seconds for a large file: a rename started meanwhile moves the article.
		await whenRenameSettled();
		const { apiUrlCreator, fileName, articleId, provider } = target;
		const url = apiUrlCreator.setArticleResource(`${fileName}.${extension}`, articleId, provider);
		const data = Buffer.from(bytes);
		const res = await FetchService.fetch(
			url,
			{ data } as unknown as BodyInit,
			MimeTypes.text,
			undefined,
			undefined,
			undefined,
			signal,
		);
		if (!res.ok) return null;
		const { path, lfs }: Omit<SavedVideo, "size"> = await res.json();
		if (!signal.aborted)
			rememberAddedVideo({ provider, articleId, articlePath: apiUrlCreator.articlePath }, path, file);
		return { path, lfs, size };
	} catch (error) {
		if (!signal.aborted) reportFailedSave(error, file);
		return null;
	}
};

// Not through ResourceService: its ResourceStore fingerprints every byte on the main thread.
export const saveVideoFile = (
	approved: ApprovedVideo,
	target: VideoUploadTarget,
	signal: AbortSignal,
): Promise<SavedVideo | null> => traced("video-save", () => save(approved, target, signal));

export const discardSavedVideo = async (
	{ path }: SavedVideo,
	{ apiUrlCreator, articleId, provider, embeddedResources }: VideoUploadTarget,
) => {
	if (embeddedResources) return embeddedResources.deleteResource(path);
	takeAddedVideo({ provider, articleId, articlePath: apiUrlCreator.articlePath }, path);
	await FetchService.fetch(apiUrlCreator.deleteArticleResource(path, articleId, provider));
};

/** A saved file a page read of its article dropped: the trash gives it back if the article names it after all. */
export const trashSavedVideo = (
	{ path }: SavedVideo,
	{ apiUrlCreator, articleId, provider, embeddedResources }: VideoUploadTarget,
) => {
	if (embeddedResources) return embeddedResources.deleteResource(path);
	const article = { provider, articleId, articlePath: apiUrlCreator.articlePath };
	takeAddedVideo(article, path);
	return trashArticleVideo(apiUrlCreator, article, path);
};

export const noticeVideosOutsideLfs = (saved: SavedVideo[], { hasGitSource }: VideoUploadTarget) => {
	if (hasGitSource && saved.some((video) => !video.lfs)) void alertVideoOutsideLfs();
};
