import type { Editor } from "@tiptap/core";
import { useEffect, useReducer, useRef } from "react";

/**
 * Re-render a node view when what it reads from the editor changes. A node view updates only when its own node does;
 * a step also shows its siblings' titles and the step the scenario is on, which change without touching it.
 */
const useEditorSnapshot = <T>(editor: Editor, read: () => T): T => {
	const [, forceUpdate] = useReducer((count: number) => count + 1, 0);
	const readRef = useRef(read);
	readRef.current = read;
	const lastRef = useRef<string>();

	useEffect(() => {
		const onTransaction = () => {
			const next = JSON.stringify(readRef.current());
			if (next === lastRef.current) return;
			lastRef.current = next;
			forceUpdate();
		};
		editor.on("transaction", onTransaction);
		return () => {
			editor.off("transaction", onTransaction);
		};
	}, [editor]);

	const value = read();
	lastRef.current = JSON.stringify(value);
	return value;
};

export default useEditorSnapshot;
