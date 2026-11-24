import { shownPaths } from "@ext/markdown/elements/video/edit/logic/followVideoFiles";
import {
	toastVideosNotAdded,
	toastVideoUploadStopped,
	toastVideoUploadStoppedForRevision,
} from "@ext/markdown/elements/video/edit/logic/videoUploadAlerts";
import type { VideoUploadState } from "@ext/markdown/elements/video/render/components/VideoUploadStatus";
import type { Editor, JSONContent } from "@tiptap/core";
import type { Node } from "@tiptap/pm/model";
import { type EditorState, Plugin, PluginKey, type Transaction } from "@tiptap/pm/state";
import { Decoration, DecorationSet, type EditorView } from "@tiptap/pm/view";

interface TrackedBlock {
	upload: VideoUploadState;
	pos: number;
	placeholder: boolean;
	saving: boolean;
	/** Names of the files of its batch waiting to be inserted after it. */
	queued: string[];
}

/** A file saved into its block, until the article write that names it lands: a read of the article before then lacks it. */
export interface UnwrittenVideo {
	upload: VideoUploadState;
	path: string;
	trash: () => Promise<unknown>;
}

interface Uploads {
	blocks: TrackedBlock[];
	unwritten: UnwrittenVideo[];
}

interface Change {
	track?: Omit<TrackedBlock, "saving">;
	saved?: VideoUploadState;
	untrack?: VideoUploadState;
	unwritten?: UnwrittenVideo;
	written?: VideoUploadState;
	stopped?: VideoUploadState[];
	/** The document came from outside the editor: the uploads it drops were stopped and named before. */
	replaced?: boolean;
}

const key = new PluginKey<Uploads>("videoUploads");

// Absent in an editor built without the video node.
const uploadsOf = (state: EditorState): Uploads | undefined => key.getState(state);

const posOf = (doc: Node, block: Node | null): number | null => {
	let found: number | null = null;
	doc.descendants((node, pos) => {
		if (node === block) found = pos;
		return found === null;
	});
	return found;
};

const followed = (tr: Transaction, block: TrackedBlock): TrackedBlock | null => {
	const mapped = tr.mapping.mapResult(block.pos, 1);
	if (!mapped.deletedAfter) return { ...block, pos: mapped.pos };
	const moved = posOf(tr.doc, tr.before.nodeAt(block.pos));
	return moved === null ? null : { ...block, pos: moved };
};

const changed = ({ blocks, unwritten }: Uploads, change: Change): Uploads => {
	const kept = blocks
		.filter((block) => block.upload !== change.untrack && !change.stopped?.includes(block.upload))
		.map((block) => (block.upload === change.saved ? { ...block, saving: false } : block));
	const files = unwritten.filter((file) => file.upload !== change.written);
	return {
		blocks: change.track ? [...kept, { ...change.track, saving: true }] : kept,
		unwritten: change.unwritten ? [...files, change.unwritten] : files,
	};
};

const withChange = (tr: Transaction, change: Change) => tr.setMeta(key, { ...tr.getMeta(key), ...change });

export const trackVideoUpload = (tr: Transaction, pos: number, upload: VideoUploadState) =>
	withChange(tr, { track: { upload, pos, placeholder: false, queued: [] } });

export const trackVideoPlaceholder = (tr: Transaction, pos: number, upload: VideoUploadState, queued: string[]) =>
	withChange(tr, { track: { upload, pos, placeholder: true, queued } });

export const showVideoSaved = (tr: Transaction, upload: VideoUploadState) => withChange(tr, { saved: upload });

export const untrackVideoUpload = (tr: Transaction, upload: VideoUploadState) => withChange(tr, { untrack: upload });

export const rememberUnwrittenVideo = (tr: Transaction, video: UnwrittenVideo) => withChange(tr, { unwritten: video });

export const forgetUnwrittenVideo = (tr: Transaction, upload: VideoUploadState) => withChange(tr, { written: upload });

export const trackedVideoPos = (state: EditorState, upload: VideoUploadState): number | null =>
	key.getState(state).blocks.find((block) => block.upload === upload)?.pos ?? null;

const withoutPlaceholdersOf = (tr: Transaction, blocks: TrackedBlock[]): Transaction => {
	const placeholders = blocks.filter((block) => block.placeholder).sort((a, b) => b.pos - a.pos);
	for (const { pos } of placeholders) tr.delete(pos, pos + tr.doc.nodeAt(pos).nodeSize);
	return tr;
};

const savingIn = (state: EditorState): TrackedBlock[] => uploadsOf(state)?.blocks.filter((block) => block.saving) ?? [];

/** The document as it goes to disk: a block still waiting for its file is not part of the article yet. */
export const withoutVideoPlaceholders = (state: EditorState): Node => {
	const waiting = savingIn(state);
	return waiting.length ? withoutPlaceholdersOf(state.tr, waiting).doc : state.doc;
};

export const cancelVideoUploads = (state: EditorState) => {
	for (const { upload } of key.getState(state).blocks) upload.onCancel();
};

const namesOf = (blocks: TrackedBlock[]): string[] => blocks.flatMap(({ upload, queued }) => [upload.name, ...queued]);

/**
 * `incoming` drops the blocks of the uploads in flight, and of files saved since the article was last written:
 * the uploads stop and the files go to the trash, instead of a file the article does not show staying in its folder.
 */
export const stopVideoUploadsForNewDocument = (state: EditorState, incoming: Node) => {
	const uploads = uploadsOf(state);
	const saving = savingIn(state);
	if (!uploads || (!saving.length && !uploads.unwritten.length)) return;
	const shown = shownPaths(state.doc);
	const kept = shownPaths(incoming);
	const dropped = uploads.unwritten.filter(({ path }) => shown.has(path) && !kept.has(path));
	if (!saving.length && !dropped.length) return;
	cancelVideoUploads(state);
	for (const { trash } of dropped) void trash();
	toastVideoUploadStopped([...namesOf(saving), ...dropped.map(({ upload }) => upload.name)]);
};

interface OutsideContentOptions {
	meta: Record<string, unknown>;
	emitUpdate: boolean;
	clearHistory?: boolean;
}

/** Puts `content` from outside the editor in place of its document; the uploads it drops are stopped and named once. */
export const replaceWithOutsideContent = (
	editor: Editor,
	content: JSONContent,
	{ meta, emitUpdate, clearHistory = false }: OutsideContentOptions,
) => {
	stopVideoUploadsForNewDocument(editor.state, editor.schema.nodeFromJSON(content));
	let chain = editor.chain().setMeta(key, { replaced: true } satisfies Change);
	if (clearHistory) chain = chain.clearHistory();
	for (const [name, value] of Object.entries(meta)) chain = chain.setMeta(name, value);
	chain.setContent(content, { emitUpdate }).run();
};

/**
 * Stops the uploads in flight, names them, and takes their placeholders out of the document: a state kept from
 * now on holds no block that waits for a file.
 */
export const stopVideoUploadsForRevision = (view: EditorView) => {
	const saving = savingIn(view.state);
	if (!saving.length) return;
	for (const { upload } of saving) upload.onCancel();
	toastVideoUploadStoppedForRevision(namesOf(saving));
	const tr = withoutPlaceholdersOf(view.state.tr, saving)
		.setMeta("addToHistory", false)
		.setMeta("preventUpdate", true);
	view.dispatch(withChange(tr, { stopped: saving.map(({ upload }) => upload) }));
};

/** Uploads whose blocks an edit took away while their files were saving, not one of ours. */
const lostUploads = (transactions: readonly Transaction[], before: EditorState, after: EditorState) => {
	const changes = transactions.map((tr): Change | undefined => tr.getMeta(key));
	if (!transactions.some((tr) => tr.docChanged) || changes.some((change) => change?.replaced)) return [];
	const letGo = new Set(changes.flatMap((change) => [change?.untrack, ...(change?.stopped ?? [])]));
	const kept = new Set(key.getState(after).blocks.map(({ upload }) => upload));
	return savingIn(before).filter(({ upload }) => !kept.has(upload) && !letGo.has(upload));
};

export const videoUploadIn = (decorations: readonly Decoration[]): VideoUploadState | undefined =>
	decorations.find((decoration) => decoration.spec.videoUpload)?.spec.videoUpload;

const videoUploads = () =>
	new Plugin<Uploads>({
		key,
		state: {
			init: () => ({ blocks: [], unwritten: [] }),
			apply: (tr, uploads) => {
				const blocks = tr.docChanged
					? uploads.blocks.map((block) => followed(tr, block)).filter((block) => block !== null)
					: uploads.blocks;
				const kept = { ...uploads, blocks };
				const change: Change | undefined = tr.getMeta(key);
				return change ? changed(kept, change) : kept;
			},
		},
		appendTransaction: (transactions, before, after) => {
			for (const { upload, queued } of lostUploads(transactions, before, after)) {
				upload.onCancel();
				if (queued.length) toastVideosNotAdded(queued);
			}
			return null;
		},
		props: {
			decorations: (state) => {
				const saving = key.getState(state).blocks.filter((block) => block.saving);
				return DecorationSet.create(
					state.doc,
					saving.map(({ pos, upload }) =>
						Decoration.node(pos, pos + state.doc.nodeAt(pos).nodeSize, {}, { videoUpload: upload }),
					),
				);
			},
		},
	});

export default videoUploads;
