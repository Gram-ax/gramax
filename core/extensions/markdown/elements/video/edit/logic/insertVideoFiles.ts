import { awaitPendingArticleWrite } from "@core/FileStructue/Article/pendingArticleWrite";
import t from "@ext/localization/locale/translate";
import { traced } from "@ext/loggers/opentelemetry";
import { withFreshVideoFile } from "@ext/markdown/elements/video/edit/logic/followVideoFiles";
import {
	type ApprovedVideo,
	approveVideoFile,
	discardSavedVideo,
	followArticleRenames,
	noticeVideosOutsideLfs,
	type SavedVideo,
	saveVideoFile,
	trashSavedVideo,
	type VideoUploadTarget,
} from "@ext/markdown/elements/video/edit/logic/videoUpload";
import { toastVideosNotAdded } from "@ext/markdown/elements/video/edit/logic/videoUploadAlerts";
import {
	forgetUnwrittenVideo,
	rememberUnwrittenVideo,
	showVideoSaved,
	trackedVideoPos,
	trackVideoPlaceholder,
	trackVideoUpload,
	untrackVideoUpload,
} from "@ext/markdown/elements/video/edit/logic/videoUploads";
import { toVideoSizeAttrs } from "@ext/markdown/elements/video/logic/videoSize";
import type { VideoUploadState } from "@ext/markdown/elements/video/render/components/VideoUploadStatus";
import { type EditorState, NodeSelection, type Transaction } from "@tiptap/pm/state";
import { insertPoint } from "@tiptap/pm/transform";
import { toast } from "@ui-kit/Toast";
import type { EditorView } from "prosemirror-view";

interface BlockUpload {
	approved: ApprovedVideo;
	shown: VideoUploadState;
	signal: AbortSignal;
}

const blockUploadOf = (file: File, approved: ApprovedVideo): BlockUpload => {
	const controller = new AbortController();
	const shown = { name: file.name, size: approved.size, onCancel: () => controller.abort() };
	return { approved, shown, signal: controller.signal };
};

const blockPos = (view: EditorView, shown: VideoUploadState): number | null =>
	view.isDestroyed ? null : trackedVideoPos(view.state, shown);

const withVideo = (tr: Transaction, pos: number, { path, size }: SavedVideo): Transaction => {
	const { width, height } = toVideoSizeAttrs(size);
	return withFreshVideoFile(tr)
		.setNodeAttribute(pos, "path", path)
		.setNodeAttribute(pos, "width", width)
		.setNodeAttribute(pos, "height", height);
};

const savedForBlock = async (
	view: EditorView,
	{ approved, shown, signal }: BlockUpload,
	target: VideoUploadTarget,
): Promise<{ video: SavedVideo; pos: number } | null> => {
	const video = await saveVideoFile(approved, target, signal);
	if (!video) return null;
	const pos = blockPos(view, shown);
	if (pos !== null && !signal.aborted) return { video, pos };
	await discardSavedVideo(video, target);
	return null;
};

/** Dispatches `tr`, which gives the block its saved file; the edit starts the article write the file waits for. */
const dispatchSaved = (
	view: EditorView,
	tr: Transaction,
	shown: VideoUploadState,
	video: SavedVideo,
	target: VideoUploadTarget,
) => {
	const trash = () => trashSavedVideo(video, target);
	view.dispatch(rememberUnwrittenVideo(tr, { upload: shown, path: video.path, trash }));
	const { catalogName, articlePath } = target.apiUrlCreator;
	void awaitPendingArticleWrite(catalogName, articlePath).then(() => {
		if (!view.isDestroyed) view.dispatch(forgetUnwrittenVideo(view.state.tr, shown));
	});
};

const reportingFailure = (target: VideoUploadTarget, upload: () => Promise<void>): Promise<void> => {
	const stopFollowing = followArticleRenames(target);
	return traced("video-upload", upload)
		.catch(() => {
			toast(t("file-upload-failed-one"), { status: "error", icon: "triangle-alert" });
		})
		.finally(stopFollowing);
};

export const uploadIntoVideoBlock = (
	view: EditorView,
	getPos: () => number | undefined,
	file: File,
	target: VideoUploadTarget,
): Promise<void> =>
	reportingFailure(target, async () => {
		const approved = await approveVideoFile(file);
		const pos = view.isDestroyed ? undefined : getPos();
		if (!approved || pos === undefined) return;

		const upload = blockUploadOf(file, approved);
		view.dispatch(trackVideoUpload(view.state.tr, pos, upload.shown));
		try {
			const saved = await savedForBlock(view, upload, target);
			if (!saved) return;
			dispatchSaved(view, withVideo(view.state.tr, saved.pos, saved.video), upload.shown, saved.video, target);
			noticeVideosOutsideLfs([saved.video], target);
		} finally {
			if (!view.isDestroyed) view.dispatch(untrackVideoUpload(view.state.tr, upload.shown));
		}
	});

const afterTitle = ({ doc }: EditorState): number => doc.firstChild.nodeSize;

const blockInsertPos = (state: EditorState): number => {
	const { selection } = state;
	if (selection instanceof NodeSelection && selection.node.isBlock) return selection.to;
	const { $from } = selection;
	if ($from.depth === 0) return $from.pos;
	if ($from.index(0) === 0) return afterTitle(state);
	return $from.parent.isTextblock ? $from.after() : $from.pos;
};

const placeholderPos = (state: EditorState, previousBlock: number | null): number => {
	const wanted =
		previousBlock === null ? blockInsertPos(state) : previousBlock + state.doc.nodeAt(previousBlock).nodeSize;
	const resolved = state.doc.resolve(wanted);
	return insertPoint(state.doc, wanted, state.schema.nodes.video) ?? (resolved.depth ? resolved.after(1) : wanted);
};

const insertPlaceholder = (
	view: EditorView,
	after: VideoUploadState | null,
	shown: VideoUploadState,
	queued: string[],
) => {
	const { state } = view;
	const pos = placeholderPos(state, after && trackedVideoPos(state, after));
	const placeholder = state.schema.nodes.video.create({ path: "", title: "" });
	view.dispatch(trackVideoPlaceholder(state.tr.insert(pos, placeholder), pos, shown, queued).scrollIntoView());
};

const outsideHistory = (view: EditorView): Transaction => view.state.tr.setMeta("addToHistory", false);

const removePlaceholder = (view: EditorView, shown: VideoUploadState) => {
	const pos = blockPos(view, shown);
	if (pos === null) return;
	const tr = outsideHistory(view).delete(pos, pos + view.state.doc.nodeAt(pos).nodeSize);
	view.dispatch(untrackVideoUpload(tr, shown));
};

const insertVideoFile = async (
	view: EditorView,
	upload: BlockUpload,
	after: VideoUploadState | null,
	queued: string[],
	target: VideoUploadTarget,
): Promise<SavedVideo | "refused" | "lost"> => {
	insertPlaceholder(view, after, upload.shown, queued);
	try {
		const saved = await savedForBlock(view, upload, target);
		if (saved) {
			const taken = showVideoSaved(withVideo(outsideHistory(view), saved.pos, saved.video), upload.shown);
			dispatchSaved(view, after ? untrackVideoUpload(taken, after) : taken, upload.shown, saved.video, target);
			return saved.video;
		}
	} catch (error) {
		removePlaceholder(view, upload.shown);
		throw error;
	}
	const lost = view.isDestroyed || blockPos(view, upload.shown) === null;
	removePlaceholder(view, upload.shown);
	return lost ? "lost" : "refused";
};

const insertBatch = async (view: EditorView, files: File[], target: VideoUploadTarget) => {
	const saved: SavedVideo[] = [];
	let last: VideoUploadState | null = null;
	try {
		for (const [index, file] of files.entries()) {
			const approved = await approveVideoFile(file);
			if (view.isDestroyed) break;
			if (last && trackedVideoPos(view.state, last) === null) {
				toastVideosNotAdded(files.slice(index).map(({ name }) => name));
				break;
			}
			if (!approved) continue;

			const upload = blockUploadOf(file, approved);
			const queued = files.slice(index + 1).map(({ name }) => name);
			const video = await insertVideoFile(view, upload, last, queued, target);
			if (video === "lost") break;
			if (video === "refused") continue;
			saved.push(video);
			last = upload.shown;
		}
	} finally {
		if (last && !view.isDestroyed) view.dispatch(untrackVideoUpload(view.state.tr, last));
		noticeVideosOutsideLfs(saved, target);
	}
};

const insertVideoFiles = (view: EditorView, files: File[], target: VideoUploadTarget): Promise<void> =>
	reportingFailure(target, () => insertBatch(view, files, target));

export default insertVideoFiles;
