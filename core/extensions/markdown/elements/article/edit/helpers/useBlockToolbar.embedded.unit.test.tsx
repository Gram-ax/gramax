import { render, renderHook, screen } from "@testing-library/react";
import type { NodeViewProps } from "@tiptap/react";
import { GlassToolbar } from "@ui-kit/GlassToolbar";
import { TooltipProvider } from "@ui-kit/Tooltip";
import { getBlockToolbarRegistry } from "./BlockToolbarRegistry";
import { useBlockToolbar } from "./useBlockToolbar";

test.each([true, false])("block comments respect embedded=%s while content actions remain", (isEmbedded) => {
	const props = {
		editor: {
			isEditable: true,
			isDestroyed: false,
			storage: { editorContext: { resourceService: { isEmbedded } } },
		},
		node: { attrs: {} },
		getPos: () => 0,
		deleteNode: jest.fn(),
	} as unknown as NodeViewProps;
	renderHook(() => useBlockToolbar(props, <button type="button">Edit content</button>, { comment: true }));
	render(
		<TooltipProvider>
			<GlassToolbar>{getBlockToolbarRegistry(props.editor).at(0).actions}</GlassToolbar>
		</TooltipProvider>,
	);
	expect(screen.getAllByRole("button")).toHaveLength(isEmbedded ? 2 : 3);
	expect(screen.getByRole("button", { name: "Edit content" })).toBeTruthy();
});
