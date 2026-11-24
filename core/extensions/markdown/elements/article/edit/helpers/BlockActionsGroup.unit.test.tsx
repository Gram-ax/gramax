import { act, render } from "@testing-library/react";
import type { Editor } from "@tiptap/core";
import { BlockActionsGroup } from "./BlockActionsGroup";
import { getBlockToolbarRegistry } from "./BlockToolbarRegistry";

const setup = () => {
	const editor = {} as Editor;
	const registry = getBlockToolbarRegistry(editor);
	const image = Symbol("image");
	act(() => registry.set(image, { getPos: () => 3, actions: "[image actions]" }));
	return { editor, registry, image };
};

describe("The actions of a block in the toolbar", () => {
	test("stay while the toolbar hides after the block is deleted", () => {
		const { editor, registry, image } = setup();
		const { container } = render(<BlockActionsGroup editor={editor} pos={3} />);

		act(() => registry.delete(image));

		expect(container.textContent).toBe("[image actions]");
	});

	test("do not follow the toolbar to another block", () => {
		const { editor } = setup();
		const { container, rerender } = render(<BlockActionsGroup editor={editor} pos={3} />);

		rerender(<BlockActionsGroup editor={editor} pos={10} />);

		expect(container.textContent).toBe("");
	});
});
