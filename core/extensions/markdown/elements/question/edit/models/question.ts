import { editName } from "@ext/markdown/elements/question/consts";
import { QuestionConditionWidget } from "@ext/markdown/elements/question/edit/components/ConditionBadge";
import { MatrixHeaderWidget } from "@ext/markdown/elements/question/edit/components/MatrixHeaderWidget";
import QuestionComponent from "@ext/markdown/elements/question/edit/components/QuestionComponent";
import { QuestionInsertHandle } from "@ext/markdown/elements/question/edit/components/QuestionInsertHandle";
import { conditionLinksPlugin } from "@ext/markdown/elements/question/edit/logic/conditionLinksPlugin";
import { findQuestionInsertPositions } from "@ext/markdown/elements/question/edit/logic/questionInsertPositions";
import QuestionStateUpdater from "@ext/markdown/elements/question/edit/logic/questionStateUpdater";
import questionSchema from "@ext/markdown/elements/question/edit/models/questionSchema";
import type { QuestionType } from "@ext/markdown/elements/question/types";
import getExtensionOptions from "@ext/markdown/logic/getExtensionOptions";
import { mergeAttributes, Node } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { ReactNodeViewRenderer, ReactWidgetRenderer } from "@tiptap/react";
import { insertQuestionAt } from "../logic/commands/insertQuestionAt";
import { setQuestion } from "../logic/commands/setQuestion";
import { setQuestionMultiple } from "../logic/commands/setQuestionMultiple";
import { setQuestionRange } from "../logic/commands/setQuestionRange";
import { setQuestionRequired } from "../logic/commands/setQuestionRequired";
import { type QuestionSettingsPatch, setQuestionSettings } from "../logic/commands/setQuestionSettings";
import { setQuestionType } from "../logic/commands/setQuestionType";

declare module "@tiptap/core" {
	interface Commands<ReturnType> {
		question: {
			setQuestion: ({ options }: { options: { type: QuestionType } }) => ReturnType;
			setQuestionType: (type: QuestionType) => ReturnType;
			setQuestionRequired: (required: boolean) => ReturnType;
			setQuestionMultiple: (multiple: boolean) => ReturnType;
			setQuestionRange: (range: boolean) => ReturnType;
			setQuestionSettings: (patch: QuestionSettingsPatch, questionPos?: number) => ReturnType;
			insertQuestionAt: (pos: number, type: QuestionType) => ReturnType;
		};
	}
}

const findFirstAnswerOffset = (question: PMNode): number | null => {
	let found: number | null = null;
	question.forEach((child, offset) => {
		if (found === null && child.type.name === "questionAnswer") found = offset;
	});
	return found;
};

const Question = Node.create({
	...getExtensionOptions({ schema: questionSchema, name: editName }),

	parseHTML() {
		return [{ tag: "question-react-component" }];
	},

	renderHTML({ HTMLAttributes }) {
		return ["question-react-component", mergeAttributes(HTMLAttributes)];
	},

	addNodeView() {
		return ReactNodeViewRenderer(QuestionComponent);
	},

	addCommands() {
		return {
			setQuestion,
			setQuestionType,
			setQuestionRequired,
			setQuestionMultiple,
			setQuestionRange,
			setQuestionSettings,
			insertQuestionAt,
		};
	},

	addDecorations() {
		return {
			create: ({ editor, state }) => {
				const widgets: ReturnType<typeof ReactWidgetRenderer>[] = [];
				if (editor.isEditable) {
					for (const { pos, key } of findQuestionInsertPositions(state.doc)) {
						widgets.push(
							ReactWidgetRenderer(QuestionInsertHandle, {
								editor,
								pos,
								key,
								as: "div",
								side: -1,
								ignoreSelection: true,
								stopEvent: () => true,
							}),
						);
					}
				}
				state.doc.descendants((node, pos) => {
					if (node.type.name !== editName) return true;
					if (node.attrs.type === "matrix") {
						const firstAnswer = findFirstAnswerOffset(node);
						if (firstAnswer !== null) {
							widgets.push(
								ReactWidgetRenderer(MatrixHeaderWidget, {
									editor,
									pos: pos + 1 + firstAnswer,
									key: `matrix-header-${node.attrs.id}`,
									as: "div",
									side: -1,
									ignoreSelection: true,
									stopEvent: () => true,
								}),
							);
						}
					}
					if (node.attrs.showIf?.length && node.firstChild) {
						widgets.push(
							ReactWidgetRenderer(QuestionConditionWidget, {
								editor,
								pos: pos + 1 + node.firstChild.nodeSize,
								key: `question-condition-${node.attrs.id}`,
								as: "div",
								side: -1,
								ignoreSelection: true,
								stopEvent: () => true,
							}),
						);
					}
					return false;
				});
				return widgets;
			},
		};
	},

	addProseMirrorPlugins() {
		return [QuestionStateUpdater.bind(this)(), conditionLinksPlugin()];
	},
});

export default Question;
