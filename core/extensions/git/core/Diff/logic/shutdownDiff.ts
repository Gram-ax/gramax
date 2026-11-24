import { setOnlyChangesEnabled } from "@ext/git/core/Diff/components/store/DiffOnlyChangesStore";
import { onlyChangesKey, setOnlyChanges } from "@ext/git/core/Diff/logic/onlyChanges";
import type { DiffOptions } from "@gaurussel/tiptap-diff-utility";
import type { Editor } from "@tiptap/react";

const shutdownDiff = (editor: Editor, updateDiffOptions: (patch: Partial<DiffOptions>) => void) => {
	if (!editor || editor.isDestroyed) return;
	updateDiffOptions({ enabled: false, baseline: undefined });
	editor.commands.setDiffEnabled(false);
	setOnlyChanges(editor.view, false);
	setOnlyChangesEnabled(false);
	editor.commands.updateDiffLinesModel([]);
	editor.commands.updateMovedMarkers([]);
	editor.commands.updateDiffChanges([]);
	editor.view.dispatch(editor.state.tr.setMeta(onlyChangesKey, { type: "model", stops: [], keepVisible: [] }));
};

export default shutdownDiff;
