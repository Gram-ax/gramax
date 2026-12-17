import { ConditionSummary } from "@ext/conditions/components/ConditionSummary";
import t from "@ext/localization/locale/translate";
import {
	type GetPos,
	type NodeConditionProps,
	useQuizCondition,
} from "@ext/markdown/elements/question/edit/components/useConditionParents";
import { revealConditionSources } from "@ext/markdown/elements/question/edit/logic/revealConditionTarget";
import { type ReactWidgetDecorationProps, useEditorState } from "@tiptap/react";
import { useCallback } from "react";

const QuestionConditionSummaryContent = ({ editor, getPos, showIf }: NodeConditionProps) => (
	<ConditionSummary
		{...useQuizCondition(editor, getPos, showIf, "question")}
		lead={t("editor.question.condition.question-lead")}
		onReveal={() => revealConditionSources(editor, showIf)}
		tone="block"
	/>
);

const AnswerConditionSummaryContent = ({ editor, getPos, showIf }: NodeConditionProps) => (
	<ConditionSummary
		{...useQuizCondition(editor, getPos, showIf, "answer")}
		lead={t("editor.question.condition.answer-lead")}
		onReveal={() => revealConditionSources(editor, showIf)}
		tone="inline"
	/>
);

export const AnswerConditionSummary = (props: NodeConditionProps) =>
	props.showIf?.length ? <AnswerConditionSummaryContent {...props} /> : null;

const readQuestionCondition = (editor: ReactWidgetDecorationProps["editor"], widgetPos: number | undefined) => {
	if (widgetPos === undefined) return null;
	const { attrs } = editor.state.doc.resolve(widgetPos).parent;
	return { showIf: (attrs.showIf as string[] | null) ?? null, required: !!attrs.required };
};

export const QuestionConditionWidget = ({ editor, getPos }: ReactWidgetDecorationProps) => {
	const getQuestionPos: GetPos = useCallback(() => {
		const widgetPos = getPos();
		return widgetPos === undefined ? undefined : editor.state.doc.resolve(widgetPos).before();
	}, [editor, getPos]);
	const condition = useEditorState({
		editor,
		selector: ({ editor: current }) =>
			!current || current.isDestroyed ? null : readQuestionCondition(current, getPos()),
	});

	if (!condition?.showIf?.length) return null;
	return (
		<>
			<QuestionConditionSummaryContent editor={editor} getPos={getQuestionPos} showIf={condition.showIf} />
			{condition.required && (
				<span className="block pt-1 text-xs text-muted" contentEditable={false}>
					{t("editor.question.condition.required-when-shown")}
				</span>
			)}
		</>
	);
};
