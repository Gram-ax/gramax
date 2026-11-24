import type ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import FetchService from "@core-ui/ApiServices/FetchService";
import type { ResourceServiceType } from "@core-ui/ContextServices/ResourceService/ResourceService";
import enqueueVideoFileMove from "@ext/markdown/elements/video/edit/logic/videoFileQueue";
import type { VideoArticle } from "@ext/markdown/elements/video/logic/addedVideoFiles";
import isCatalogVideoPath from "@ext/markdown/elements/video/logic/isCatalogVideoPath";
import type { Node } from "@tiptap/pm/model";
import type { EditorState, Transaction } from "@tiptap/pm/state";
import { AttrStep, ReplaceAroundStep, ReplaceStep } from "@tiptap/pm/transform";

export interface VideoFilesOwner {
	resourceService: ResourceServiceType;
	apiUrlCreator: ApiUrlCreator;
}

export const articleOf = ({ resourceService, apiUrlCreator }: VideoFilesOwner): VideoArticle => ({
	provider: resourceService.provider,
	articleId: resourceService.id,
	articlePath: apiUrlCreator.articlePath,
});

export const trashArticleVideo = (apiUrlCreator: ApiUrlCreator, article: VideoArticle, path: string) => {
	const url = apiUrlCreator.trashArticleVideo(path, article.articleId, article.provider);
	return enqueueVideoFileMove(article, path, () => FetchService.fetch(url));
};

const trashVideoFile = (owner: VideoFilesOwner, path: string) =>
	void trashArticleVideo(owner.apiUrlCreator, articleOf(owner), path).catch(() => undefined);

const restoreVideoFile = async (owner: VideoFilesOwner, path: string): Promise<boolean> => {
	const { id, provider } = owner.resourceService;
	const url = owner.apiUrlCreator.restoreArticleVideo(path, id, provider);
	const res = await enqueueVideoFileMove(articleOf(owner), path, () => FetchService.fetch<boolean>(url));
	return res.ok && (await res.json());
};

// Another window or a reload may have trashed a re-shown file; restoring one in place is a no-op on the server.
const restoreShownVideoFile = (owner: VideoFilesOwner, path: string) =>
	void restoreVideoFile(owner, path).catch(() => undefined);

const FRESH_FILE = "videoFileFresh";

/** Marks `tr` as giving a block the file it has just saved: the trash cannot hold it. */
export const withFreshVideoFile = (tr: Transaction): Transaction => tr.setMeta(FRESH_FILE, true);

const collectFiles = (node: Node, into: Set<string>) => {
	if (node.type.name === "video" && isCatalogVideoPath(node.attrs.path)) into.add(node.attrs.path);
};

export const shownPaths = (doc: Node): Set<string> => {
	const shown = new Set<string>();
	doc.descendants((node) => collectFiles(node, shown));
	return shown;
};

const changedFiles = (transactions: readonly Transaction[]) => {
	const removed = new Set<string>();
	const added = new Set<string>();
	for (const tr of transactions) {
		if (!tr.docChanged || tr.getMeta("ignoreDeleteNode")) continue;
		const shownAgain = tr.getMeta(FRESH_FILE) ? new Set<string>() : added;
		tr.steps.forEach((step, index) => {
			const before = tr.docs[index];
			if (step instanceof ReplaceStep || step instanceof ReplaceAroundStep) {
				before.nodesBetween(step.from, step.to, (node) => collectFiles(node, removed));
				step.slice.content.descendants((node) => collectFiles(node, shownAgain));
			} else if (step instanceof AttrStep && step.attr === "path") {
				const node = before.nodeAt(step.pos);
				if (node?.type.name !== "video") return;
				collectFiles(node, removed);
				if (isCatalogVideoPath(step.value)) shownAgain.add(step.value);
			}
		});
	}
	// A path both taken out and put back moved within the document: nothing of it went to the trash.
	return { removed, added: new Set([...added].filter((path) => !removed.has(path))) };
};

export const followVideoFiles = (transactions: readonly Transaction[], state: EditorState, owner: VideoFilesOwner) => {
	const { removed, added } = changedFiles(transactions);
	if (!removed.size && !added.size) return;
	const shown = shownPaths(state.doc);
	for (const path of removed) if (!shown.has(path)) trashVideoFile(owner, path);
	for (const path of added) if (shown.has(path)) restoreShownVideoFile(owner, path);
};
