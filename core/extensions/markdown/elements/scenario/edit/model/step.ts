import EditStep from "@ext/markdown/elements/scenario/edit/components/EditStep";
import { selectStep, stopAtStepEdge } from "@ext/markdown/elements/scenario/edit/logic/stepKeymap";
import stepSchema from "@ext/markdown/elements/scenario/edit/model/stepSchema";
import getExtensionOptions from "@ext/markdown/logic/getExtensionOptions";
import { mergeAttributes, Node } from "@tiptap/core";
import { ReactNodeViewRenderer } from "@tiptap/react";

const Step = Node.create({
	...getExtensionOptions({ schema: stepSchema, name: "step" }),

	parseHTML() {
		return [{ tag: "step-react-component" }];
	},

	renderHTML({ HTMLAttributes }) {
		return ["step-react-component", mergeAttributes(HTMLAttributes), 0];
	},

	addNodeView() {
		return ReactNodeViewRenderer(EditStep);
	},

	addKeyboardShortcuts() {
		return {
			ArrowUp: ({ editor }) => stopAtStepEdge(editor, "up"),
			ArrowDown: ({ editor }) => stopAtStepEdge(editor, "down"),
			ArrowLeft: ({ editor }) => stopAtStepEdge(editor, "left"),
			ArrowRight: ({ editor }) => stopAtStepEdge(editor, "right"),
			"Mod-a": ({ editor }) => selectStep(editor),
		};
	},
});

export default Step;
