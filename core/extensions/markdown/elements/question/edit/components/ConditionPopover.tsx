import { TooltipIconButton } from "@components/Atoms/TooltipIconButton";
import { cn } from "@core-ui/utils/cn";
import { ConditionPopover } from "@ext/conditions/components/ConditionPopover";
import t from "@ext/localization/locale/translate";
import {
	type NodeConditionProps,
	useNodeDocState,
	useQuizCondition,
} from "@ext/markdown/elements/question/edit/components/useConditionParents";
import { hasConditionalAnswers } from "@ext/markdown/elements/question/logic/questionTypeTraits";
import type { QuestionType } from "@ext/markdown/elements/question/types";
import type { Node } from "@tiptap/pm/model";
import { GlassToolbarButton, GlassToolbarIcon } from "@ui-kit/GlassToolbar";
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui-kit/Tooltip";

const conditionLabel = (hasSources: boolean) =>
	hasSources ? t("editor.question.condition.name") : t("editor.question.condition.no-parents");

export const QuestionConditionButton = ({ editor, getPos, showIf }: NodeConditionProps) => {
	const condition = useQuizCondition(editor, getPos, showIf, "question");
	const hasSources = condition.sources.length > 0;
	const active = !!showIf?.length;
	const label = conditionLabel(hasSources);

	return (
		<Tooltip>
			<ConditionPopover {...condition} align="end">
				<TooltipTrigger asChild>
					<GlassToolbarButton
						aria-label={label}
						aria-pressed={active}
						data-state={active ? "on" : "off"}
						disabled={!hasSources}
						focusable
					>
						<GlassToolbarIcon icon="split" />
					</GlassToolbarButton>
				</TooltipTrigger>
			</ConditionPopover>
			<TooltipContent sideOffset={2}>{label}</TooltipContent>
		</Tooltip>
	);
};

const readQuestionType = (doc: Node, pos: number) => doc.resolve(pos).parent.attrs.type as QuestionType;

interface AnswerConditionButtonProps extends NodeConditionProps {
	onOpenChange?: (open: boolean) => void;
}

const OptionConditionButton = ({ editor, getPos, showIf, onOpenChange }: AnswerConditionButtonProps) => {
	const condition = useQuizCondition(editor, getPos, showIf, "answer");
	const active = !!showIf?.length;

	return (
		<ConditionPopover {...condition} align="end" onOpenChange={onOpenChange}>
			<TooltipIconButton
				aria-pressed={active}
				className={cn("size-6 shrink-0 p-0", active ? "text-primary-fg" : "text-muted")}
				disabled={!condition.sources.length}
				disabledReason={t("editor.question.condition.no-parents")}
				icon="split"
				size="sm"
				tooltip={t("editor.question.condition.name")}
				variant="text"
			/>
		</ConditionPopover>
	);
};

export const AnswerConditionButton = (props: AnswerConditionButtonProps) => {
	const questionType = useNodeDocState(props.editor, props.getPos, readQuestionType, null);
	return questionType && hasConditionalAnswers(questionType) ? <OptionConditionButton {...props} /> : null;
};
