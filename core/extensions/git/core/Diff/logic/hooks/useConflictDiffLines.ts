import { type ChangeStop, conflictStops } from "@ext/git/core/Diff/logic/changeStops";
import type { ProseMirrorDiffLine } from "@ext/git/core/Diff/logic/model/ProseMirrorDiffLine";
import { onlyChangesKey } from "@ext/git/core/Diff/logic/onlyChanges";
import toDiffLines from "@ext/git/core/Diff/logic/toDiffLines";
import type { GitConflictRegion } from "@ext/markdown/elements/gitConflict/edit/logic/gitConflictDocument";
import type { Editor } from "@tiptap/react";
import { useEffect } from "react";

const publish = (
	editor: Editor | null,
	conflicts: GitConflictRegion[],
	extra: ProseMirrorDiffLine[] = [],
	panelStops: ChangeStop[] = [],
) => {
	if (!editor || editor.isDestroyed) return;
	const lines = [...extra, ...toDiffLines([], undefined, conflicts)];
	editor.commands.updateDiffLinesModel(lines);
	editor.view.dispatch(
		editor.state.tr.setMeta(onlyChangesKey, {
			type: "model",
			stops: [...panelStops, ...conflictStops(lines)],
			keepVisible: [],
		}),
	);
};

const useConflictDiffLines = (
	editor: Editor | null,
	conflicts: GitConflictRegion[],
	active: boolean,
	extra: ProseMirrorDiffLine[] = [],
	panelStops: ChangeStop[] = [],
) => {
	useEffect(() => {
		if (!active || !editor || editor.isDestroyed) return;
		publish(editor, conflicts, extra, panelStops);
	}, [active, conflicts, editor, extra, panelStops]);

	useEffect(() => {
		if (!active || !editor || editor.isDestroyed) return;
		return () => publish(editor, []);
	}, [active, editor]);
};

export default useConflictDiffLines;
