import { getEditorStore } from "@core-ui/stores/EditorStore";
import { timing } from "@core-ui/timings";
import { getGitConflictRegions } from "@ext/markdown/elements/gitConflict/edit/logic/gitConflictDocument";
import type { Editor } from "@tiptap/react";
import { useEffect } from "react";

interface UsePublishHealthOnConflictChangeOptions {
	editor: Editor | null;
	isOpen: boolean;
	recheck: () => unknown;
}

const hasUnresolvedConflict = (editor: Editor) =>
	getGitConflictRegions(editor.state.doc).some((conflict) => !conflict.resolution);

const usePublishHealthOnConflictChange = ({ editor, isOpen, recheck }: UsePublishHealthOnConflictChangeOptions) => {
	useEffect(() => {
		if (!isOpen || !editor || editor.isDestroyed) return;
		let timeout: ReturnType<typeof setTimeout> | null = null;
		let unresolved = hasUnresolvedConflict(editor);
		const onUpdate = () => {
			if (editor.isDestroyed) return;
			const next = hasUnresolvedConflict(editor);
			if (next === unresolved) return;
			unresolved = next;
			if (timeout) clearTimeout(timeout);
			timeout = setTimeout(() => {
				const flushUpdate = getEditorStore().flushUpdate;
				void (flushUpdate ? flushUpdate() : Promise.resolve()).then(() => recheck());
			}, timing("saveDebounceMs") + 100);
		};
		editor.on("update", onUpdate);
		return () => {
			editor.off("update", onUpdate);
			if (timeout) clearTimeout(timeout);
		};
	}, [editor, isOpen, recheck]);
};

export default usePublishHealthOnConflictChange;
