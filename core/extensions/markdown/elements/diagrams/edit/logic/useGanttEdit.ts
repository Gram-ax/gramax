import ResourceService from "@core-ui/ContextServices/ResourceService/ResourceService";
import applyGanttEdit from "@ext/markdown/elements/diagrams/diagrams/mermaid/gantt/applyGanttEdit";
import createGanttFileHistory from "@ext/markdown/elements/diagrams/diagrams/mermaid/gantt/createGanttFileHistory";
import type { GanttEditHandler } from "@ext/markdown/elements/diagrams/diagrams/mermaid/gantt/useGanttDrag";
import { getEditorContext } from "@ext/markdown/elementsUtils/editorContext/EditorContext";
import type { Editor } from "@tiptap/core";
import type { NodeViewProps } from "@tiptap/react";
import { useCallback, useEffect, useMemo } from "react";

// The edits of one code, one after another: each reads the text the one before it wrote.
interface GanttCode {
	queue: Promise<unknown>;
	writing: { text: string; count: number };
	history: ReturnType<typeof createGanttFileHistory>;
}

const createGanttCode = (): GanttCode => ({
	queue: Promise.resolve(),
	writing: { text: "", count: 0 },
	history: createGanttFileHistory(),
});

// A file's code lasts while the article is open: one per editor and file, so two diagrams of one file share its
// queue and undo, and a node moved in the text keeps them.
const fileCodes = new WeakMap<Editor, Map<string, GanttCode>>();

const fileCodeOf = (editor: Editor, src: string) => {
	const files = fileCodes.get(editor) ?? new Map<string, GanttCode>();
	fileCodes.set(editor, files);
	const code = files.get(src) ?? createGanttCode();
	files.set(src, code);
	return code;
};

const enqueue = <T>(code: GanttCode, run: () => Promise<T>) => {
	const next = code.queue.then(run);
	code.queue = next.catch(() => undefined);
	return next;
};

// `code`, not `key`: on a Russian layout the key is «я», and the editor would undo something else.
const isUndoKey = (event: KeyboardEvent) => (event.metaKey || event.ctrlKey) && event.code === "KeyZ";

// A revision or foreign content is shown in an editable editor, and a file write would land in the working copy.
const canWrite = (editor: Editor) => !editor.isDestroyed && editor.isEditable && !getEditorContext(editor).noWrite;

// A drag in the Gantt writes its code back: into the node for a diagram in the text, where the editor's history
// undoes it, or into the file, where this hook keeps the undo while the diagram is selected.
const useGanttEdit = ({ node, editor, selected, getPos, updateAttributes }: NodeViewProps) => {
	const { getBuffer, setResource } = ResourceService.value;
	const src: string | undefined = node.attrs.src;
	const nodeCode = useMemo(createGanttCode, []);
	const code = src ? fileCodeOf(editor, src) : nodeCode;

	// The code as it is now: a file write still on its way is newer than the resource store.
	const currentText = useCallback((): string => {
		if (src) return code.writing.count ? code.writing.text : (getBuffer(src)?.toString() ?? "");
		const position = getPos();
		return (
			(typeof position === "number" ? editor.state.doc.nodeAt(position)?.attrs.content : node.attrs.content) ?? ""
		);
	}, [src, code, getBuffer, getPos, editor, node.attrs.content]);

	const writeFile = useCallback(
		async (text: string) => {
			code.writing = { text, count: code.writing.count + 1 };
			try {
				return (await setResource(src, text, undefined, true)) !== undefined;
			} finally {
				code.writing.count--;
			}
		},
		[src, code, setResource],
	);

	const editGantt: GanttEditHandler = useCallback(
		(index, edit) =>
			enqueue(code, async () => {
				const text = currentText();
				const next = await applyGanttEdit(text, index, edit);
				// The model was read in the mermaid queue: an undo or another write may have changed the code meanwhile.
				if (next === text || currentText() !== text || !canWrite(editor)) return false;
				if (!src) {
					updateAttributes({ content: next });
					return true;
				}
				if (!(await writeFile(next))) return false;
				code.history.record(text, next);
				return true;
			}),
		[code, currentText, src, updateAttributes, editor, writeFile],
	);

	useEffect(() => {
		if (!editor || editor.isDestroyed || !selected || !src || !canWrite(editor)) return;

		const onKeyDown = (event: KeyboardEvent) => {
			if (!isUndoKey(event) || event.target !== editor.view.dom) return;
			const direction = event.shiftKey ? "redo" : "undo";
			if (!code.history.canStep(direction)) return;
			event.preventDefault();
			event.stopImmediatePropagation();
			// In the same queue as the drags: the step reads the code after every edit before it was written.
			void enqueue(code, async () => {
				const step = code.history.step(currentText(), direction);
				if (step && canWrite(editor) && (await writeFile(step.text))) step.commit();
			});
		};

		const dom = editor.view.dom;
		dom.addEventListener("keydown", onKeyDown, true);
		return () => dom.removeEventListener("keydown", onKeyDown, true);
	}, [editor, selected, src, code, currentText, writeFile]);

	return canWrite(editor) ? editGantt : undefined;
};

export default useGanttEdit;
