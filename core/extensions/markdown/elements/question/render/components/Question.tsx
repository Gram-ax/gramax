import { classNames } from "@components/libs/classNames";
import { usePlatform } from "@core-ui/hooks/usePlatform";
import { cn } from "@core-ui/utils/cn";
import { ConditionalReveal } from "@ext/conditions/components/ConditionalReveal";
import { Answer } from "@ext/markdown/elements/answer/render/components/Answer";
import { useQuestionsStore } from "@ext/markdown/elements/question/render/logic/QuestionsProvider";
import {
	useAnimateConditions,
	useRestoreConditionFocus,
} from "@ext/markdown/elements/question/render/logic/useRestoreConditionFocus";
import type { QuestionType } from "@ext/markdown/elements/question/types";
import { QuizArticleBottom } from "@ext/quiz/components/QuizArticleBottom";
import { QuizAttemptCard } from "@ext/quiz/components/QuizAttemptCard";
import { QuizAttemptPlaceholder } from "@ext/quiz/components/QuizAttemptPlaceholder";
import { QuizConditionAnnouncer } from "@ext/quiz/components/QuizConditionAnnouncer";
import { useIsQuizEnabled } from "@ext/quiz/hooks/useIsQuizEnabled";
import { useQuizQuestionsLocked } from "@ext/quiz/hooks/useQuizQuestionsLocked";
import { useRequiredForViewer } from "@ext/quiz/hooks/useRequiredForViewer";
import { Children, type ComponentType, isValidElement, memo, type ReactNode } from "react";
import { shallow } from "zustand/shallow";
import { type FocusState, questionPosition } from "../logic/QuestionsStore";
import { useQuestionVisible } from "../logic/useQuestionVisibility";
import { MatrixQuestionInput } from "./MatrixQuestionInput";
import { RankingQuestionInput } from "./RankingQuestionInput";
import { SelectQuestionInput } from "./SelectQuestionInput";
import { TextFieldsInput } from "./TextFieldsInput";

const contentClassName = cn(
	"flex min-w-0 flex-col gap-4 w-full p-4 pl-0",
	"[&>div>div]:flex [&>div>div]:flex-col [&>div>div]:gap-[0.75em]",
	"[&>div>div>p:first-of-type]:relative [&>div>div>p:first-of-type]:mb-[0.4em] [&>div>div>p:first-of-type]:text-[1.2em] [&>div>div>p:first-of-type]:font-semibold [&>div>div>p:first-of-type]:leading-[1.6] [&>div>div>p:first-of-type]:text-[color:var(--color-article-heading-text)]",
);

const requiredMarkClassName = cn(
	"[&>div>div>p:first-of-type]:after:absolute [&>div>div>p:first-of-type]:after:ml-[0.2em] [&>div>div>p:first-of-type]:after:text-status-error [&>div>div>p:first-of-type]:after:content-['*']",
	// The editor placeholder floats with zero height, so a star after it lands on the next line.
	"[&>div>div>p.is-empty:first-of-type]:after:content-none",
);

interface BaseQuestionProps {
	children: ReactNode;
	id?: string;
	type?: QuestionType;
	required?: boolean;
	focused?: boolean;
	focusState?: FocusState;
	contentClassName?: string;
}

export const BaseQuestion = memo(({ children, id, required, focused, focusState, ...props }: BaseQuestionProps) => {
	return (
		<div
			className={classNames("question flex bg-primary-bg rounded-xl border border-secondary-border", {
				"shadow-focus": focused && focusState !== "error",
				"shadow-focus-error": focused && focusState === "error",
			})}
			data-question-id={id}
			data-required={required}
		>
			<div className="p-4" contentEditable={false}>
				<div className="question-number flex items-center justify-center border text-secondary-fg shadow-soft-sm h-8 w-8 p-2 border-primary-border bg-secondary-bg-hover rounded-full font-medium" />
			</div>
			<div
				className={cn(contentClassName, required && requiredMarkClassName, props.contentClassName)}
				data-required={required}
			>
				{children}
			</div>
		</div>
	);
});

const QUESTION_INPUTS: Partial<Record<QuestionType, ComponentType<{ questionId: string }>>> = {
	select: SelectQuestionInput,
	ranking: RankingQuestionInput,
	matrix: MatrixQuestionInput,
	text: TextFieldsInput,
};

const withoutAnswers = (children: ReactNode) =>
	Children.toArray(children).filter((child) => !(isValidElement(child) && child.type === Answer));

const QuestionContent = ({ children, id, required, type }: BaseQuestionProps) => {
	const { isDocportal } = usePlatform();
	const visible = useQuestionVisible(id);
	const restoreFocus = useRestoreConditionFocus();
	const animate = useAnimateConditions();
	const QuestionInput = QUESTION_INPUTS[type];
	const requiredForViewer = useRequiredForViewer(required, type);

	const { isFocused, focusState } = useQuestionsStore(
		(store) => ({
			isFocused: store.focusState?.questionId === id,
			focusState: store.focusState?.state,
		}),
		shallow,
	);

	return (
		<>
			<ConditionalReveal animate={animate} onHideWithFocus={restoreFocus} visible={visible}>
				<div className={cn("mb-4 mt-4", !isDocportal && "pointer-events-none")}>
					<BaseQuestion focused={isFocused} focusState={focusState} id={id} required={requiredForViewer}>
						<div>
							<div>
								{QuestionInput ? (
									<>
										{withoutAnswers(children)}
										<QuestionInput questionId={id} />
									</>
								) : (
									children
								)}
							</div>
						</div>
					</BaseQuestion>
				</div>
			</ConditionalReveal>
		</>
	);
};

const ReaderQuestion = (props: BaseQuestionProps) => {
	const locked = useQuizQuestionsLocked();
	const number = useQuestionsStore((store) => questionPosition(store.questions, props.id).index + 1);
	return locked ? <QuizAttemptPlaceholder number={number} questionId={props.id} /> : <QuestionContent {...props} />;
};

export const Question = (props: BaseQuestionProps) => {
	const enabled = useIsQuizEnabled();
	const { isFirst, isLast } = useQuestionsStore((store) => {
		const { index, count } = questionPosition(store.questions, props.id);
		return { isFirst: index === 0, isLast: index >= 0 && index === count - 1 };
	}, shallow);
	return (
		<>
			{enabled && isFirst && <QuizAttemptCard />}
			{enabled ? <ReaderQuestion {...props} /> : <QuestionContent {...props} />}
			{isLast && (
				<>
					<QuizConditionAnnouncer />
					<QuizArticleBottom />
				</>
			)}
		</>
	);
};
