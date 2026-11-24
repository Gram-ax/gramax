import ignoreInternalDrags from "@ext/markdown/elements/fileHandler/ignoreInternalDrags";
import { Slice } from "@tiptap/pm/model";
import { Plugin } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";

const drop = (dragging: unknown) => {
	const handleDrop = jest.fn(() => true);
	const plugin = ignoreInternalDrags(new Plugin({ props: { handleDrop } }));
	const view = { dragging } as unknown as EditorView;
	const result = plugin.props.handleDrop.call(plugin, view, {} as DragEvent, Slice.empty, true);
	return { result, handleDrop };
};

describe("ignoreInternalDrags", () => {
	test("leaves a block dragged inside the editor to ProseMirror, even when the drop carries a file", () => {
		const { result, handleDrop } = drop({ slice: Slice.empty, move: true });

		expect(result).toBe(false);
		expect(handleDrop).not.toHaveBeenCalled();
	});

	test("still handles files dropped from outside the editor", () => {
		const { result, handleDrop } = drop(null);

		expect(result).toBe(true);
		expect(handleDrop).toHaveBeenCalled();
	});
});
