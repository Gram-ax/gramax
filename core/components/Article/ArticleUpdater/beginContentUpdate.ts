import { getEditorStore } from "@core-ui/stores/EditorStore";
import { withoutVideoPlaceholders } from "@ext/markdown/elements/video/edit/logic/videoUploads";
import { getEditorContext } from "@ext/markdown/elementsUtils/editorContext/EditorContext";
import type { ArticleUpdateOptions } from "./ArticleUpdaterService";
import applyPageContent from "./applyPageContent";
import { isUnchangedContent } from "./isUnchangedContent";
import parseArticleContent from "./parseArticleContent";

const beginContentUpdate = ({ keepLocalEdits }: ArticleUpdateOptions) => {
	const editorAtRead = getEditorStore().editor;
	const docAtRead = editorAtRead?.state.doc;
	const savedAtRead = editorAtRead && withoutVideoPlaceholders(editorAtRead.state);

	const isStale = (content: string): boolean => {
		const editor = getEditorStore().editor;
		if (!keepLocalEdits || !docAtRead || !editor || editor.state.doc === docAtRead) return false;
		const parsed = parseArticleContent(content);
		return !!parsed && !!savedAtRead && isUnchangedContent(savedAtRead, parsed);
	};

	const apply = (content: string) => {
		const editor = getEditorStore().editor;
		// isDestroyed, not just null: tiptap's destroy() nulls commandManager and schema, so
		// chain() below would throw on a destroyed instance. The store can still hold one —
		// switching the article view (ArticleViewService.setLoadingView) unmounts the editor
		// while this update is already in flight.
		if (!editor || editor.isDestroyed) return;
		if (getEditorContext(editor).noWrite) return;
		const parsed = parseArticleContent(content);
		if (!parsed) return;
		// Skip the focus-resetting setContent when nothing actually changed — backstop
		// against a self-write echo that reaches the active article (structural files like
		// _index.md are exempt from watcher self-write suppression, so editing a section
		// landing article echoes back here; a genuine external edit yields a different doc
		// and still applies).
		if (isUnchangedContent(withoutVideoPlaceholders(editor.state), parsed)) return;
		applyPageContent(editor, parsed);
	};

	return { isStale, apply };
};

export default beginContentUpdate;
