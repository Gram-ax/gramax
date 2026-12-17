import type { ClientArticleProps } from "@core/SitePresenter/SitePresenter";
import type ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import type { ResourceServiceType } from "@core-ui/ContextServices/ResourceService/ResourceService";
import { getClipboardOrigin } from "@ext/markdown/elements/copyArticles/handlers/clipboardOrigin";
import type { ClipboardSource } from "@ext/markdown/elements/copyArticles/handlers/copy";
import { collectCopyFragmentHandlers } from "@ext/markdown/elements/copyArticles/handlers/copyFragmentHandler";
import { cancelPendingPaste, mapPendingPaste } from "@ext/markdown/elements/copyArticles/handlers/paste/pendingPaste";
import { handleCopy, handleCut } from "@ext/markdown/elements/copyArticles/plugins/copyCutHandlers";
import { headingPaste } from "@ext/markdown/elements/copyArticles/plugins/headingPaste";
import { pasteBetweenMark } from "@ext/markdown/elements/copyArticles/plugins/pasteBetweenMark";
import { restoreDeletedFiles } from "@ext/markdown/elements/copyArticles/plugins/restoreDeletedFiles";
import {
	transformPasted,
	transformPastedHTML,
	transformPastedText,
} from "@ext/markdown/elements/copyArticles/plugins/transformPastedTypes";
import { type EditorContextValue, getEditorContext } from "@ext/markdown/elementsUtils/editorContext/EditorContext";
import { type Editor, Extension } from "@tiptap/core";
import { Plugin, type Transaction } from "@tiptap/pm/state";
import type { EditorView } from "prosemirror-view";

const selectNodes = (editor: Editor): boolean => {
	const { doc, selection } = editor.state;
	if (doc.childCount < 2) return false;

	const title = doc.firstChild;
	const inTitle = title === selection.$from.parent;
	const titleTaken = selection.from === 1 && selection.to === 1 + title.content.size;
	// Ctrl+A in the title takes the title alone -- but only while there is something left to take.
	// An article whose body holds no text at all (a lone HTML block, a lone image) gives the caret
	// nowhere to go but the empty title, so that branch selected an empty range and the shortcut
	// looked broken; the same happened on a second press once the title was already selected.
	const selectTitle = inTitle && title.content.size > 0 && !titleTaken;
	const from = selectTitle ? 1 : title.nodeSize;
	const to = selectTitle ? 1 + title.content.size : doc.content.size;

	editor.commands.setTextSelection({
		from: from,
		to: to,
	});

	return true;
};

const getClipboardSource = (context: EditorContextValue, resourceService: ResourceServiceType): ClipboardSource => {
	const { apiUrlCreator, catalogProps, articleProps, pageDataContext } = context;
	return {
		catalogName: catalogProps?.name,
		articlePath: apiUrlCreator?.articlePath ?? articleProps?.ref?.path,
		itemId: resourceService?.id,
		provider: resourceService?.provider,
		origin: getClipboardOrigin(pageDataContext),
	};
};

declare module "@tiptap/core" {
	interface Commands<ReturnType> {
		copyArticles: {
			clearHistory: () => ReturnType;
		};
	}
}

interface CopyArticlesOptions {
	articleProps: ClientArticleProps;
	apiUrlCreator: ApiUrlCreator;
	resourceService: ResourceServiceType;
}

const CopyArticles = Extension.create<CopyArticlesOptions>({
	name: "copyArticles",

	addOptions() {
		return {
			articleProps: null,
			apiUrlCreator: null,
			resourceService: null,
		};
	},

	addKeyboardShortcuts() {
		return {
			"Mod-a": () => selectNodes(this.editor),
			"Mod-A": () => selectNodes(this.editor),
			// Keys are matched by case: "Mod-z" is a plain Cmd/Ctrl+Z (other layouts through the keyCode), "Mod-Z" -- with Caps Lock.
			"Mod-z": () => cancelPendingPaste(this.editor.view) || this.editor.commands.undo(),
			"Mod-Z": () => cancelPendingPaste(this.editor.view) || this.editor.commands.undo(),
			"Mod-Y": () => this.editor.commands.redo(),
			// Unhandled, prosemirror-keymap retries the chord without Shift and finds undo.
			"Shift-Mod-Z": () => this.editor.commands.redo() || true,
		};
	},

	addCommands() {
		return {
			clearHistory:
				() =>
				({ chain }) => {
					return chain()
						.setMeta("ignoreDeleteNode", true)
						.setMeta("ignoreDeleteMark", true)
						.setMeta("addToHistory", false)
						.run();
				},
		};
	},

	addProseMirrorPlugins() {
		return [
			new Plugin({
				props: {
					handleDOMEvents: {
						copy: (view: EditorView, event: ClipboardEvent) => {
							const context = getEditorContext(this.editor);
							const { articleProps } = context;
							const resourceService = context.resourceService ?? this.options.resourceService;
							if (!articleProps || !resourceService) return false;

							handleCopy(
								view,
								event,
								articleProps,
								resourceService,
								this.editor.storage.comment?.comments,
								getClipboardSource(context, resourceService),
								context.apiUrlCreator ?? this.options.apiUrlCreator,
								collectCopyFragmentHandlers(this.editor),
							);
							return true;
						},
						cut: (view: EditorView, event: ClipboardEvent) => {
							const context = getEditorContext(this.editor);
							const { articleProps } = context;
							const resourceService = context.resourceService ?? this.options.resourceService;
							if (!articleProps || !resourceService) return false;

							handleCut(
								view,
								event,
								articleProps,
								resourceService,
								this.editor.storage.comment?.comments,
								getClipboardSource(context, resourceService),
								context.apiUrlCreator ?? this.options.apiUrlCreator,
								collectCopyFragmentHandlers(this.editor),
							);
							return true;
						},
					},
					transformPastedHTML,
					transformPastedText,
					transformPasted: (slice, view) => {
						const withTypes = transformPasted(slice, view.state);
						return pasteBetweenMark(withTypes, view.state);
					},
				},
				appendTransaction: (transactions: Transaction[], oldState, newState) => {
					mapPendingPaste(this.editor.view, transactions);
					const titleTr = headingPaste(transactions, oldState, newState);
					if (titleTr) return titleTr;

					const context = getEditorContext(this.editor);
					const resourceService = context.resourceService ?? this.options.resourceService;
					if (resourceService) restoreDeletedFiles(transactions, resourceService);
					return null;
				},
			}),
		];
	},
});

export default CopyArticles;
