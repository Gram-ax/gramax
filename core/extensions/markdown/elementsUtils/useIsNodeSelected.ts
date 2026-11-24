import type { NodeViewProps } from "@tiptap/core";
import { NodeSelection } from "@tiptap/pm/state";
import { useEffect, useState } from "react";

/** The node view's `selected` goes stale when the node moves with its parent's content; read the editor state instead. */
const useIsNodeSelected = (editor: NodeViewProps["editor"], getPos: NodeViewProps["getPos"]): boolean => {
	const [isSelected, setIsSelected] = useState(false);

	useEffect(() => {
		if (!editor || editor.isDestroyed) return;

		const update = () => {
			const selection = editor.state.selection;
			setIsSelected(selection instanceof NodeSelection && selection.from === getPos());
		};

		update();
		editor.on("transaction", update);

		return () => {
			editor.off("transaction", update);
		};
	}, [editor, getPos]);

	return isSelected;
};

export default useIsNodeSelected;
