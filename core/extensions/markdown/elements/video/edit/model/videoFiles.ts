import type ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import type { ResourceServiceType } from "@core-ui/ContextServices/ResourceService/ResourceService";
import { followVideoFiles } from "@ext/markdown/elements/video/edit/logic/followVideoFiles";
import {
	hasVideoWithoutFile,
	withoutPastedVideoFiles,
} from "@ext/markdown/elements/video/edit/logic/pastedVideoBlocks";
import { alertVideoNotBrought } from "@ext/markdown/elements/video/edit/logic/videoUploadAlerts";
import { getEditorContext } from "@ext/markdown/elementsUtils/editorContext/EditorContext";
import { Extension } from "@tiptap/core";
import type { Slice } from "@tiptap/pm/model";
import { Plugin } from "@tiptap/pm/state";
import type { EditorProps } from "@tiptap/pm/view";

interface VideoFilesOptions {
	apiUrlCreator: ApiUrlCreator;
	resourceService: ResourceServiceType;
}

export const VIDEO_FILES = "videoFiles";

// ProseMirror runs transformPasted and then, within the same paste or drop, its handler: the first tells the second.
const pastedVideoFilesProps = (): EditorProps => {
	let cleared = false;
	const sayIfCleared = (slice: Slice) => {
		if (cleared && hasVideoWithoutFile(slice)) void alertVideoNotBrought();
		cleared = false;
		return false;
	};
	return {
		transformPasted: (slice, view) => {
			// A block dragged inside this editor is not parsed from the clipboard and keeps its file.
			const pasted = view.dragging ? { slice, cleared: false } : withoutPastedVideoFiles(slice);
			cleared = pasted.cleared;
			return pasted.slice;
		},
		handlePaste: (_view, _event, slice) => sayIfCleared(slice),
		handleDrop: (_view, _event, slice) => sayIfCleared(slice),
	};
};

const VideoFiles = Extension.create<VideoFilesOptions>({
	name: VIDEO_FILES,

	addOptions() {
		return { apiUrlCreator: null, resourceService: null };
	},

	addProseMirrorPlugins() {
		return [
			new Plugin({
				props: pastedVideoFilesProps(),
				appendTransaction: (transactions, _oldState, newState) => {
					const context = getEditorContext(this.editor);
					const resourceService = context.resourceService ?? this.options.resourceService;
					const apiUrlCreator = context.apiUrlCreator ?? this.options.apiUrlCreator;
					const writes = this.editor.isEditable && !context.noWrite;
					if (!writes || !resourceService || !apiUrlCreator) return null;
					const owner = { resourceService, apiUrlCreator };
					followVideoFiles(transactions, newState, owner);
					return null;
				},
			}),
		];
	},
});

export default VideoFiles;
