import { type Editor, getExtensionField, getSchemaTypeByName, type ParentConfig } from "@tiptap/core";
import type { Fragment, MarkType, NodeType, Slice } from "@tiptap/pm/model";
import type { EditorView } from "@tiptap/pm/view";

export interface CreatedFragment {
	fragment: Fragment;
	plainText: string;
	deleteRange?: { from: number; to: number };
}

export interface CopyFragmentContext {
	view: EditorView;
	slice: Slice;
	plainText: string;
}

export type CopyFragmentHandler = (ctx: CopyFragmentContext) => CreatedFragment | null;

declare module "@tiptap/core" {
	interface NodeConfig<Options, Storage> {
		addCopyFragmentHandler?: (this: {
			name: string;
			options: Options;
			storage: Storage;
			editor: Editor;
			type: NodeType;
			parent: ParentConfig<NodeConfig<Options, Storage>>["addCopyFragmentHandler"];
		}) => CopyFragmentHandler | null;
	}

	interface MarkConfig<Options, Storage> {
		addCopyFragmentHandler?: (this: {
			name: string;
			options: Options;
			storage: Storage;
			editor: Editor;
			type: MarkType;
			parent: ParentConfig<MarkConfig<Options, Storage>>["addCopyFragmentHandler"];
		}) => CopyFragmentHandler | null;
	}

	interface ExtensionConfig<Options, Storage> {
		addCopyFragmentHandler?: (this: {
			name: string;
			options: Options;
			storage: Storage;
			editor: Editor;
			parent: ParentConfig<ExtensionConfig<Options, Storage>>["addCopyFragmentHandler"];
		}) => CopyFragmentHandler | null;
	}
}

export const collectCopyFragmentHandlers = (editor: Editor): CopyFragmentHandler[] => {
	const handlers: CopyFragmentHandler[] = [];
	for (const extension of editor.extensionManager.extensions) {
		const addHandler = getExtensionField<(() => CopyFragmentHandler | null) | undefined>(
			extension,
			"addCopyFragmentHandler",
			{
				name: extension.name,
				options: extension.options,
				storage: (editor.storage as unknown as Record<string, unknown>)[extension.name],
				editor,
				type: getSchemaTypeByName(extension.name, editor.schema),
			},
		);
		if (!addHandler) continue;
		const handler = addHandler();
		if (handler) handlers.push(handler);
	}
	return handlers;
};
