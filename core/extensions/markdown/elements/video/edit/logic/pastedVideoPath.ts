import FetchService from "@core-ui/ApiServices/FetchService";
import AppBusy from "@core-ui/AppBusy";
import {
	type ClipboardOrigin,
	isSameClipboardOrigin,
} from "@ext/markdown/elements/copyArticles/handlers/clipboardOrigin";
import type { ClipboardSource } from "@ext/markdown/elements/copyArticles/handlers/copy";
import { articleOf, type VideoFilesOwner } from "@ext/markdown/elements/video/edit/logic/followVideoFiles";
import enqueueVideoFileMove from "@ext/markdown/elements/video/edit/logic/videoFileQueue";
import { alertVideoNotBrought } from "@ext/markdown/elements/video/edit/logic/videoUploadAlerts";
import { articleKey, type VideoArticle } from "@ext/markdown/elements/video/logic/addedVideoFiles";
import isCatalogVideoPath from "@ext/markdown/elements/video/logic/isCatalogVideoPath";

const sourceArticleOf = (source: ClipboardSource): VideoArticle => ({
	provider: source.provider,
	articleId: source.itemId,
	articlePath: source.articlePath,
});

export const isOwnArticle = (source: ClipboardSource, owner: VideoFilesOwner) =>
	source.catalogName === owner.apiUrlCreator.catalogName &&
	articleKey(sourceArticleOf(source)) === articleKey(articleOf(owner));

export const bringVideoFile = (path: string, owner: VideoFilesOwner, source: ClipboardSource) => {
	const from = { catalogName: source.catalogName, articlePath: source.itemId || source.articlePath };
	const { id, provider } = owner.resourceService;
	const url = owner.apiUrlCreator.bringArticleVideo(path, { ...from, providerType: source.provider }, id, provider);
	// The paste dispatches nothing until the copy is there: the unsaved mark is all that shows it meanwhile.
	return AppBusy.run("save", () =>
		enqueueVideoFileMove(sourceArticleOf(source), path, () => FetchService.fetch<{ path: string } | null>(url)),
	);
};

const pastedWithoutFile = (): string => {
	void alertVideoNotBrought();
	return "";
};

const pastedVideoPath = async (
	path: string,
	owner: VideoFilesOwner,
	source: ClipboardSource | undefined,
	origin: ClipboardOrigin | undefined,
): Promise<string> => {
	if (!isCatalogVideoPath(path)) return path;
	if (!source?.catalogName || !isSameClipboardOrigin(source.origin, origin)) return pastedWithoutFile();
	if (isOwnArticle(source, owner)) return path;

	const res = await bringVideoFile(path, owner, source);
	if (!res.ok) return "";
	const brought = await res.json();
	return brought ? brought.path : pastedWithoutFile();
};

export default pastedVideoPath;
