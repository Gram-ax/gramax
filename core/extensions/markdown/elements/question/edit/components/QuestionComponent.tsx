import { cn } from "@core-ui/utils/cn";
import t, { type TranslationKey } from "@ext/localization/locale/translate";
import { NodeViewContextableWrapper } from "@ext/markdown/core/element/NodeViewContextableWrapper";
import { useBlockToolbar } from "@ext/markdown/elements/article/edit/helpers/useBlockToolbar";
import { QuestionInputEditor } from "@ext/markdown/elements/question/edit/components/inputEditors/QuestionInputEditor";
import QuestionActions from "@ext/markdown/elements/question/edit/components/QuestionActions";
import { BaseQuestion } from "@ext/markdown/elements/question/render/components/Question";
import { NodeViewContent, type NodeViewProps } from "@tiptap/react";
import { Button } from "@ui-kit/Button";
import { memo, type ReactNode, useCallback, useRef } from "react";
import type { QuestionType } from "../../types";

const ADD_ANSWER_LABEL: Partial<Record<QuestionType, TranslationKey>> = {
	one: "editor.question.answer.add",
	many: "editor.question.answer.add",
	select: "editor.question.answer.add",
	ranking: "editor.question.answer.add",
	matrix: "editor.question.matrix.add-row",
	text: "editor.question.field.add",
};

const FIELDS_LAYOUT = cn(
	"[&>div>div]:flex-row [&>div>div]:flex-wrap [&>div>div]:gap-x-3 [&>div>div]:gap-y-2",
	"[&>div>div>:not([data-field-width])]:basis-full [&>div>div>[data-field-width]]:min-w-0",
	"[&>div>div>[data-field-width='full']]:basis-full",
	"[&>div>div>[data-field-width='1/2']]:basis-[calc((100%-0.75rem)/2)]",
	"[&>div>div>[data-field-width='1/3']]:basis-[calc((100%-1.5rem)/3)]",
	"[&>div>div>[data-field-width='1/4']]:basis-[calc((100%-2.25rem)/4)]",
);

const CONTENT_LAYOUT: Partial<Record<QuestionType, string>> = {
	text: FIELDS_LAYOUT,
	matrix: "[&>div>div]:gap-0",
};

const QuestionBottom = ({ addAnswer, label }: { addAnswer: () => void; label: TranslationKey }) => {
	return (
		<Button
			className="ml-auto w-full"
			contentEditable={false}
			onPointerDown={addAnswer}
			startIcon="plus"
			variant="outline"
		>
			{t(label)}
		</Button>
	);
};

const Question = memo(
	({
		addAnswer,
		required,
		type,
		input,
	}: {
		addAnswer: () => void;
		required: boolean;
		id: string;
		type: QuestionType;
		input: ReactNode;
	}) => {
		const addLabel = ADD_ANSWER_LABEL[type];
		return (
			<BaseQuestion contentClassName={CONTENT_LAYOUT[type]} required={required}>
				<NodeViewContent />
				{input}
				{addLabel && <QuestionBottom addAnswer={addAnswer} label={addLabel} />}
			</BaseQuestion>
		);
	},
);

const QuestionComponent = (props: NodeViewProps) => {
	const { editor, getPos, node } = props;
	const hoverElementRef = useRef<HTMLDivElement>(null);
	const type = node.attrs.type as QuestionType;

	const addAnswer = useCallback(() => {
		const node = editor.state.doc.nodeAt(getPos());
		if (!node) return;
		const insertPos = getPos() + node.nodeSize - 1;

		editor.chain().focus(insertPos).addQuestionAnswer().run();
	}, [editor, getPos]);

	useBlockToolbar(props, <QuestionActions editor={editor} getPos={getPos} node={node} />, {});

	return (
		<NodeViewContextableWrapper
			aria-label={node.firstChild?.textContent}
			props={props}
			ref={hoverElementRef}
			role="group"
		>
			<div className="mb-4 mt-4">
				<Question
					addAnswer={addAnswer}
					id={node.attrs.id}
					input={<QuestionInputEditor editor={editor} getPos={getPos} node={node} />}
					required={node.attrs.required}
					type={type}
				/>
			</div>
		</NodeViewContextableWrapper>
	);
};

export default QuestionComponent;
