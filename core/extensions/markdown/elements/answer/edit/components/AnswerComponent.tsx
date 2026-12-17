import t from "@ext/localization/locale/translate";
import { NodeViewContextableWrapper } from "@ext/markdown/core/element/NodeViewContextableWrapper";
import { MatrixRowEditor } from "@ext/markdown/elements/answer/edit/components/MatrixRowEditor";
import { RankingRowEditor } from "@ext/markdown/elements/answer/edit/components/RankingRowEditor";
import { TextFieldEditor } from "@ext/markdown/elements/answer/edit/components/TextFieldEditor";
import {
	getAvailableChildrens,
	isPlaceholderAnswer,
} from "@ext/markdown/elements/answer/edit/logic/getAvailableChildrens";
import { getLeftComponentByType } from "@ext/markdown/elements/answer/edit/logic/getLeftComponentByType";
import { AnswerContent, BaseAnswerContainer } from "@ext/markdown/elements/answer/render/components/Answer";
import type { AnswerType } from "@ext/markdown/elements/answer/types";
import { AnswerConditionSummary } from "@ext/markdown/elements/question/edit/components/ConditionBadge";
import { AnswerLinksButton } from "@ext/markdown/elements/question/edit/components/ConditionLinks";
import { AnswerConditionButton } from "@ext/markdown/elements/question/edit/components/ConditionPopover";
import type { NodeConditionProps } from "@ext/markdown/elements/question/edit/components/useConditionParents";
import type { QuizCorrect } from "@ext/markdown/elements/question/types";
import { useIsSurvey } from "@ext/quiz/hooks/useIsSurvey";
import { NodeViewContent, type NodeViewProps, NodeViewWrapper } from "@tiptap/react";
import { ActionReveal } from "@ui-kit/Animate";
import { IconButton } from "@ui-kit/Button";
import { ComponentVariantProvider } from "@ui-kit/Providers";
import { type ComponentType, memo, useCallback, useState } from "react";

interface AnswerProps<T extends AnswerType = AnswerType> extends NodeConditionProps {
	answerId: string;
	correct: QuizCorrect;
	type: T;
	updateCorrect?: () => void;
	deleteAnswer: () => void;
}

interface AnswerLeftProps {
	type: AnswerType;
	correct: QuizCorrect;
	updateCorrect?: () => void;
}

interface AnswerRightProps extends NodeConditionProps {
	answerId: string;
	deleteAnswer: () => void;
}

const AnswerLeft = ({ type, correct, updateCorrect }: AnswerLeftProps) => {
	return getLeftComponentByType({ type, value: correct ?? false, onChange: updateCorrect, disabled: !updateCorrect });
};

const AnswerRight = ({ answerId, deleteAnswer, editor, getPos, showIf }: AnswerRightProps) => {
	const [conditionOpen, setConditionOpen] = useState(false);
	const [linksOpen, setLinksOpen] = useState(false);

	return (
		<ComponentVariantProvider variant="glass">
			<div className="ml-auto flex shrink-0 items-center" contentEditable={false}>
				<AnswerLinksButton answerId={answerId} editor={editor} onOpenChange={setLinksOpen} />
				<ActionReveal
					contentClassName="items-center gap-0.5"
					isVisible={conditionOpen || linksOpen}
					revealOnGroupInteraction
					width="3.125rem"
				>
					<AnswerConditionButton
						editor={editor}
						getPos={getPos}
						onOpenChange={setConditionOpen}
						showIf={showIf}
					/>
					<IconButton
						aria-label={t("delete")}
						className="size-6 shrink-0 p-0"
						icon="trash"
						onClick={deleteAnswer}
						size="sm"
						variant="text"
					/>
				</ActionReveal>
			</div>
		</ComponentVariantProvider>
	);
};

const Answer = memo(({ answerId, correct, type, updateCorrect, deleteAnswer, editor, getPos, showIf }: AnswerProps) => {
	const { right, left, content } = getAvailableChildrens(type);

	return (
		<BaseAnswerContainer className="group" correct={correct}>
			<AnswerContent>
				{left && <AnswerLeft correct={correct} type={type} updateCorrect={updateCorrect} />}
				{content && <NodeViewContent className="w-full [&>div>:last-of-type]:mb-0" />}
				{right && (
					<AnswerRight
						answerId={answerId}
						deleteAnswer={deleteAnswer}
						editor={editor}
						getPos={getPos}
						showIf={showIf}
					/>
				)}
			</AnswerContent>
			<AnswerConditionSummary editor={editor} getPos={getPos} showIf={showIf} />
		</BaseAnswerContainer>
	);
});

const ANSWER_EDITORS: Partial<Record<AnswerType, ComponentType<NodeViewProps>>> = {
	text: TextFieldEditor,
	ranking: RankingRowEditor,
	matrix: MatrixRowEditor,
};

const AnswerComponent = (props: NodeViewProps) => {
	const { node, deleteNode, editor, getPos } = props;
	const { answerId, type, correct, showIf } = node.attrs as {
		answerId: string;
		type: AnswerType;
		correct: boolean;
		showIf: string[] | null;
	};
	const isSurvey = useIsSurvey();

	const updateCorrect = useCallback(() => {
		if (type !== "radio" && type !== "checkbox") return;

		editor
			.chain()
			.focus(getPos() + 1)
			.command(({ tr, dispatch }) => {
				const newTr = tr.setNodeAttribute(getPos(), "correct", !correct);
				dispatch?.(newTr);
				return true;
			})
			.run();
	}, [editor, correct, getPos, type]);

	const deleteAnswer = useCallback(() => {
		deleteNode();
	}, [deleteNode]);

	if (isPlaceholderAnswer(type)) {
		return (
			<NodeViewWrapper className="hidden">
				<NodeViewContent />
			</NodeViewWrapper>
		);
	}

	const AnswerEditor = ANSWER_EDITORS[type];
	if (AnswerEditor) {
		return (
			<NodeViewContextableWrapper props={props}>
				<AnswerEditor {...props} />
			</NodeViewContextableWrapper>
		);
	}

	return (
		<NodeViewContextableWrapper aria-label={node.textContent} props={props} role="group">
			<Answer
				answerId={answerId}
				correct={isSurvey ? null : correct}
				deleteAnswer={deleteAnswer}
				editor={editor}
				getPos={getPos}
				showIf={showIf}
				type={type}
				updateCorrect={isSurvey ? undefined : updateCorrect}
			/>
		</NodeViewContextableWrapper>
	);
};

export default AnswerComponent;
