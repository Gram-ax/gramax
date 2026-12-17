import t from "@ext/localization/locale/translate";
import { useQuestionsStore } from "@ext/markdown/elements/question/render/logic/QuestionsProvider";
import { inDocumentOrder, type StoredQuestion } from "@ext/markdown/elements/question/render/logic/QuestionsStore";
import { GroupHeader } from "@ext/navigation/article/render/GroupHeader";
import { tocLinkStyles } from "@ext/navigation/article/render/TocLink";
import { useQuizAttemptState } from "@ext/quiz/attempts/QuizAttemptProvider";
import { QuizNavigationTimerBadge } from "@ext/quiz/components/QuizNavigationTimer";
import {
	QuizQuestionRow,
	QuizQuestionsGroup,
	quizListClassName,
	quizListContainerClassName,
	quizListItemClassName,
} from "@ext/quiz/components/QuizQuestionsGroup";
import { useIsQuizEnabled } from "@ext/quiz/hooks/useIsQuizEnabled";
import { useQuizQuestionsLocked } from "@ext/quiz/hooks/useQuizQuestionsLocked";
import { useRequiredForViewer } from "@ext/quiz/hooks/useRequiredForViewer";
import { isAnswerable } from "@ext/quiz/logic/visibility";
import { Icon } from "@ui-kit/Icon";
import { memo, useMemo } from "react";
import { shallow } from "zustand/shallow";

const QuestionResultIcon = ({ isCorrected }: { isCorrected: StoredQuestion["isCorrected"] }) => {
	if (isCorrected === true) return <Icon className="ml-auto shrink-0 text-status-success" icon="check" />;
	if (isCorrected === false) return <Icon className="ml-auto shrink-0 text-status-error" icon="x" />;
	return <Icon className="ml-auto shrink-0 text-status-info" icon="check" size="sm" />;
};

const QuestionLink = ({ question, index, locked }: { question: StoredQuestion; index: number; locked: boolean }) => {
	const { active, finished, setFocusedQuestion } = useQuestionsStore(
		(store) => ({
			active: store.focusState?.questionId === question.id,
			finished: store.state.type === "finished",
			setFocusedQuestion: store.setFocusedQuestion,
		}),
		shallow,
	);
	const required = useRequiredForViewer(question.isRequired, question.type);

	const scrollToQuestion = () => {
		document
			.querySelector(`[data-question-id="${CSS.escape(question.id)}"]`)
			?.scrollIntoView({ behavior: "smooth", block: "center" });
		setFocusedQuestion(question.id, "default");
	};

	return (
		<QuizQuestionRow
			active={active}
			onSelect={scrollToQuestion}
			required={!locked && required}
			result={
				locked ? (
					<Icon className="ml-auto shrink-0 text-muted" icon="lock-keyhole" size="sm" />
				) : (
					finished && <QuestionResultIcon isCorrected={question.isCorrected} />
				)
			}
			title={(!locked && question.title) || `${t("quiz.info.question")} ${index + 1}`}
		/>
	);
};

const statusClassName: Record<"passed" | "failed", string> = {
	passed: "text-status-success",
	failed: "text-status-error",
};

const Statistics = () => {
	const { passed, countOfCorrectAnswers } = useQuestionsStore(
		(store) => ({
			passed: store.state.passed,
			countOfCorrectAnswers: store.state.countOfCorrectAnswers,
		}),
		shallow,
	);

	if (passed === null) return null;
	const status = passed ? "passed" : "failed";

	return (
		<div className="flex min-h-0 flex-col">
			<GroupHeader className="flex items-center gap-2 opacity-70 uppercase">
				<Icon className="size-4" icon="chart-no-axes-column" />
				<span>{t("quiz.info.statistics.title")}</span>
			</GroupHeader>
			<div className={quizListContainerClassName}>
				<ul className={quizListClassName}>
					<li className={quizListItemClassName}>
						<span className={tocLinkStyles({ className: "justify-between hover:text-muted" })}>
							{t("quiz.info.statistics.correct-answers")}
							<span>{countOfCorrectAnswers ?? 0}</span>
						</span>
					</li>
					<li className={quizListItemClassName}>
						<span className={tocLinkStyles({ className: statusClassName[status] })}>
							{t(`quiz.info.statistics.${status}`)}
						</span>
					</li>
				</ul>
			</div>
		</div>
	);
};

const QuizNavigationQuestions = () => {
	const locked = useQuizQuestionsLocked();
	const hasAttempt = useQuizAttemptState((state) => !!state.attempt);

	const { finished, questions, visibleIds } = useQuestionsStore(
		(store) => ({
			finished: store.state.type === "finished",
			questions: store.questions,
			visibleIds: inDocumentOrder(store.questions)
				.filter((question) => locked || isAnswerable(store.visibility, question.id))
				.map((question) => question.id)
				.join(","),
		}),
		shallow,
	);

	const questionsArray = useMemo(() => {
		const visible = new Set(visibleIds.split(","));
		return inDocumentOrder(questions).filter((question) => visible.has(question.id));
	}, [questions, visibleIds]);
	const answeredCount = useMemo(
		() => questionsArray.filter((question) => Object.values(question.selectedAnswers).length).length,
		[questionsArray],
	);

	if (!questionsArray.length) return null;

	return (
		<div className="grid min-h-0 grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)] gap-2" data-share-height>
			<QuizQuestionsGroup
				counter={`${answeredCount}/${questionsArray.length}`}
				counterTooltip={`${t("quiz.info.answered")}/${t("quiz.info.total")}`}
				timer={hasAttempt ? <QuizNavigationTimerBadge /> : undefined}
				title={t("quiz.info.title")}
			>
				{questionsArray.map((question, index) => (
					<QuestionLink index={index} key={question.id} locked={locked} question={question} />
				))}
			</QuizQuestionsGroup>
			{finished && <Statistics />}
		</div>
	);
};

export const QuizNavigationInfo = memo(() => (useIsQuizEnabled() ? <QuizNavigationQuestions /> : null));
