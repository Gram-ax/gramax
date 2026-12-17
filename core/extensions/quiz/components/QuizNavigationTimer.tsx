import ArticleRefService from "@core-ui/ContextServices/ArticleRef";
import t from "@ext/localization/locale/translate";
import { useQuizAttemptClock } from "@ext/quiz/attempts/QuizAttemptProvider";
import { formatQuizRemainingTime } from "@ext/quiz/logic/formatQuizRemainingTime";
import { QUIZ_ATTEMPT_CARD_ID } from "@ext/quiz/logic/quizReaderTargets";
import { useReducedMotion } from "motion/react";
import { QuizTimerBadge } from "./QuizTimerBadge";
import { QuizTimerButton } from "./QuizTimerButton";

const useQuizTimer = () => {
	const seconds = useQuizAttemptClock((state) => state.remainingSeconds);
	const warning = useQuizAttemptClock((state) => state.lastMinute);
	const time = formatQuizRemainingTime(seconds);
	return { time, warning, label: t("quiz.attempt.remaining-time", { time }) };
};

export const QuizNavigationTimerBadge = () => <QuizTimerBadge {...useQuizTimer()} />;

const CARD_SCROLL_GAP_PX = 16;

const useScrollToQuizAttempt = () => {
	const articleRef = ArticleRefService.value;
	const reducedMotion = useReducedMotion();
	return () => {
		const article = articleRef.current;
		const card = document.getElementById(QUIZ_ATTEMPT_CARD_ID);
		if (!card) return;
		const behavior = reducedMotion ? "auto" : "smooth";
		if (!article?.contains(card)) {
			card.scrollIntoView({ behavior, block: "start" });
			card.focus({ preventScroll: true });
			return;
		}
		const cardTop = card.getBoundingClientRect().top;
		const articleTop = article.getBoundingClientRect().top;
		const scrollTop = article.scrollTop;
		const borderTop = article.clientTop;
		article.scrollTo({ top: scrollTop + cardTop - articleTop - borderTop - CARD_SCROLL_GAP_PX, behavior });
		card.focus({ preventScroll: true });
	};
};

export const QuizNavigationTimerButton = () => {
	const timer = useQuizTimer();
	const scrollToAttempt = useScrollToQuizAttempt();
	return <QuizTimerButton {...timer} onClick={scrollToAttempt} />;
};
