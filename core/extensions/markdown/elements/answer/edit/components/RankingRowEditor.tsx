import { TooltipIconButton } from "@components/Atoms/TooltipIconButton";
import { cn } from "@core-ui/utils/cn";
import t from "@ext/localization/locale/translate";
import { useParentQuestion } from "@ext/markdown/elements/answer/edit/logic/useParentQuestion";
import { AnswerContent, BaseAnswerContainer } from "@ext/markdown/elements/answer/render/components/Answer";
import { AnswerConditionSummary } from "@ext/markdown/elements/question/edit/components/ConditionBadge";
import { AnswerConditionButton } from "@ext/markdown/elements/question/edit/components/ConditionPopover";
import { useIsSurvey } from "@ext/quiz/hooks/useIsSurvey";
import { findRepeatedLabels } from "@ext/quiz/logic/uniqueOptionLabels";
import type { Node } from "@tiptap/pm/model";
import { NodeViewContent, type NodeViewProps } from "@tiptap/react";
import { ActionReveal } from "@ui-kit/Animate";
import { Icon } from "@ui-kit/Icon";
import { useState } from "react";

const getAnswerTitles = (question: Node) => {
	const titles: string[] = [];
	question.forEach((child) => {
		if (child.type.name === "questionAnswer") titles.push(child.textContent);
	});
	return titles;
};

export const RankingRowEditor = ({ node, editor, getPos, deleteNode }: NodeViewProps) => {
	const [conditionOpen, setConditionOpen] = useState(false);
	const isSurvey = useIsSurvey();
	const ranking = useParentQuestion(editor, getPos, (question, { answerNumber }) => ({
		position: answerNumber,
		isRepeated: findRepeatedLabels(getAnswerTitles(question))[answerNumber - 1] ?? false,
		correctOrder: !!question.attrs.correctOrder,
		rankCount: question.attrs.rankCount as number | null,
	}));
	const position = ranking?.position ?? 0;
	const isCorrectPlace = !isSurvey && ranking?.correctOrder && position <= (ranking.rankCount ?? position);

	return (
		<BaseAnswerContainer className="group" correct={null}>
			<AnswerContent>
				<span className="flex items-center gap-1 text-muted" contentEditable={false}>
					<span className="cursor-grab" data-drag-handle draggable>
						<Icon icon="grip-vertical" />
					</span>
					<span
						className={cn(
							"w-5 text-right tabular-nums",
							isCorrectPlace && "font-medium text-status-success",
						)}
					>
						{position}.
					</span>
				</span>
				<NodeViewContent className="w-full [&>div>:last-of-type]:mb-0" />
				<span className="flex shrink-0 items-center gap-1 text-sm text-muted" contentEditable={false}>
					<ActionReveal
						contentClassName="items-center gap-0.5"
						isVisible={conditionOpen}
						revealOnGroupInteraction
						width="3.125rem"
					>
						<AnswerConditionButton
							editor={editor}
							getPos={getPos}
							onOpenChange={setConditionOpen}
							showIf={node.attrs.showIf}
						/>
						<TooltipIconButton
							className="size-6 shrink-0 p-0"
							icon="trash"
							onClick={deleteNode}
							size="sm"
							tooltip={t("delete")}
							variant="text"
						/>
					</ActionReveal>
				</span>
			</AnswerContent>
			{ranking?.isRepeated && (
				<span className="pl-7 text-xs text-status-error" contentEditable={false}>
					{t("editor.question.ranking.duplicate")}
				</span>
			)}
			<AnswerConditionSummary editor={editor} getPos={getPos} showIf={node.attrs.showIf} />
		</BaseAnswerContainer>
	);
};
