import imageSchema from "@ext/markdown/elements/image/edit/model/imageSchema";
import { getEditorContext } from "@ext/markdown/elementsUtils/editorContext/EditorContext";
import getExtensionOptions from "@ext/markdown/logic/getExtensionOptions";
import { mergeAttributes, Node } from "@tiptap/core";
import { ReactNodeViewRenderer } from "@tiptap/react";
import ImageComponent from "../components/ImageComponent";
import { convertImageToInline } from "../logic/convertToInline";

declare module "@tiptap/core" {
	interface Commands<ReturnType> {
		image: {
			imageToInline: () => ReturnType;
			setImage: (options: { src: string; alt?: string; title?: string }) => ReturnType;
		};
	}
}

const Image = Node.create({
	...getExtensionOptions({ schema: imageSchema, name: "image" }),

	parseHTML() {
		return [{ tag: "image-react-component" }];
	},

	renderHTML({ HTMLAttributes }) {
		return ["image-react-component", mergeAttributes(HTMLAttributes)];
	},

	addNodeView() {
		return ReactNodeViewRenderer(ImageComponent);
	},

	addCommands() {
		return {
			imageToInline:
				() =>
				({ state, dispatch }) =>
					convertImageToInline(getEditorContext(this.editor).hasTitle !== false)(state, dispatch),
			setImage:
				(options) =>
				({ commands }) => {
					return commands.insertContent({
						type: this.name,
						attrs: options,
					});
				},
		};
	},
});

export default Image;
