import { cn } from "@core-ui/utils/cn";
// biome-ignore lint/style/noRestrictedImports: fix in future
import styled from "@emotion/styled";
import { ConditionalReveal } from "@ext/conditions/components/ConditionalReveal";
import { getLeftComponentByType } from "@ext/markdown/elements/answer/edit/logic/getLeftComponentByType";
import { useAnswerProps } from "@ext/markdown/elements/answer/render/logic/useAnswerProps";
import type { AnswerType } from "@ext/markdown/elements/answer/types";
import { useAnswerVisible } from "@ext/markdown/elements/question/render/logic/useQuestionVisibility";
import {
	useAnimateConditions,
	useRestoreConditionFocus,
} from "@ext/markdown/elements/question/render/logic/useRestoreConditionFocus";
import type { QuizCorrect } from "@ext/markdown/elements/question/types";
import { Skeleton } from "@ui-kit/Skeleton";
import { type ComponentType, type HTMLAttributes, memo, type ReactNode, useCallback, useId, useMemo } from "react";
import { DateAnswerInput } from "./DateAnswerInput";
import { NumberAnswerInput } from "./NumberAnswerInput";
import { RatingAnswerInput } from "./RatingAnswerInput";
import { ScaleAnswerInput } from "./ScaleAnswerInput";
import { SliderAnswerInput } from "./SliderAnswerInput";
import { UserAnswerInput } from "./UserAnswerInput";

interface BaseAnswerContainerProps extends HTMLAttributes<HTMLDivElement> {
	correct: QuizCorrect;
	children: ReactNode;
	selected?: boolean;
	disabled?: boolean;
}

interface AnswerProps {
	type: AnswerType;
	questionId: string;
	answerId: string;
	children?: ReactNode;
}

const baseClassName =
	"relative answer p-0.5 pl-2 pr-2 rounded-lg border border-secondary-border bg-secondary-bg hover:bg-secondary-bg-hover transition-all text-primary-fg hover:border-primary-border shadow-soft-sm";
const correctClassName =
	"border-status-success-secondary-border bg-status-success-bg hover:bg-status-success-bg-hover hover:border-status-success-secondary-border";
const incorrectClassName =
	"border-status-error-secondary-border bg-status-error-bg hover:bg-status-error-bg-hover hover:border-status-error-secondary-border";
const selectedClassName = "hover:bg-secondary-bg-hover bg-primary-bg hover:border-primary-border";
const infoClassName = "bg-primary-bg";
const disabledClassName = "pointer-events-none";

export const AnswerContent = styled.div`
	display: flex;
	gap: 0.5em;
	align-items: center;
	flex: 1;

	&.invisible {
		opacity: 0;
		pointer-events: none;
	}

	> div > :last-of-type {
		margin-bottom: 0;
	}
`;

export const BaseAnswerContainer = memo(
	({ children, correct, selected, disabled, className = "", ...props }: BaseAnswerContainerProps) => {
		return (
			<div
				{...props}
				className={cn(
					baseClassName,
					correct && correctClassName,
					typeof correct === "boolean" && !correct && incorrectClassName,
					selected && selectedClassName,
					className,
					disabled && correct === null && infoClassName,
					disabled && disabledClassName,
				)}
			>
				{children}
			</div>
		);
	},
);

const ChoiceAnswer = memo(({ type, questionId, answerId, children }: AnswerProps): JSX.Element => {
	const { isCorrected, setAnswer, value, state } = useAnswerProps(questionId, answerId);
	const visible = useAnswerVisible(questionId, answerId);
	const restoreFocus = useRestoreConditionFocus();
	const animate = useAnimateConditions();
	const isSelected = !!value;
	const labelId = useId();

	const LeftComponent = useMemo(
		() => getLeftComponentByType({ type, value: isSelected, labelledBy: labelId, disabled: state !== "answering" }),
		[type, isSelected, labelId, state],
	);

	const onClick = useCallback(
		() => setAnswer(questionId, answerId, !isSelected),
		[setAnswer, questionId, answerId, isSelected],
	);

	return (
		<ConditionalReveal
			animate={animate}
			closedClassName="-mt-[0.75em]"
			onHideWithFocus={restoreFocus}
			visible={visible}
		>
			<BaseAnswerContainer
				className="cursor-pointer"
				correct={isCorrected}
				disabled={state !== "answering"}
				onClick={onClick}
				selected={isCorrected === undefined && isSelected}
			>
				{state === "loading" && <Skeleton className="absolute top-0 left-0 w-full h-full" />}
				<AnswerContent className={cn(state === "loading" && "invisible")}>
					{LeftComponent}
					<div id={labelId}>{children}</div>
				</AnswerContent>
			</BaseAnswerContainer>
		</ConditionalReveal>
	);
});

const ANSWER_COMPONENTS: Partial<Record<AnswerType, ComponentType<AnswerProps>>> = {
	radio: ChoiceAnswer,
	checkbox: ChoiceAnswer,
	date: DateAnswerInput,
	user: UserAnswerInput,
	number: NumberAnswerInput,
	slider: SliderAnswerInput,
	scale: ScaleAnswerInput,
	rating: RatingAnswerInput,
};

export const Answer = memo((props: AnswerProps): JSX.Element => {
	const Component = ANSWER_COMPONENTS[props.type];
	return Component ? <Component {...props} /> : null;
});
