import ArticlePropsService from "@core-ui/ContextServices/ArticleProps";
import t from "@ext/localization/locale/translate";
import { useQuestionsStore } from "@ext/markdown/elements/question/render/logic/QuestionsProvider";
import { useQuizAttemptState } from "@ext/quiz/attempts/QuizAttemptProvider";
import type { QuizFact } from "@ext/quiz/components/QuizFacts";
import type { QuizTone } from "@ext/quiz/components/QuizIconTile";
import { selectQuizFooterState } from "@ext/quiz/hooks/useQuizFooterState";
import type { IconCode } from "@ui-kit/Icon";
import { shallow } from "zustand/shallow";

export interface QuizOutcome {
	title: string;
	subtitle?: QuizFact[];
	tone: QuizTone;
	icon: IconCode;
}

export const useQuizOutcome = (): QuizOutcome | null => {
	const footer = useQuestionsStore(selectQuizFooterState, shallow);
	const questionCount = useQuestionsStore((store) => Object.keys(store.questions).length);
	const result = useQuizAttemptState((state) => state.result);
	const attemptsLeft = useQuizAttemptState((state) => state.attemptsLeft);
	const settings = ArticlePropsService.value?.quiz;
	const timedOut = !!result?.timedOut && (footer.kind === "scored" || footer.kind === "sent");
	if (footer.kind !== "scored" && !timedOut) return null;

	const correct = timedOut ? result.score : footer.kind === "scored" ? footer.correct : null;
	const total = footer.kind === "scored" ? footer.total : questionCount;
	const passed = timedOut ? result.passed : footer.kind === "scored" ? footer.passed : null;
	const score = typeof correct === "number" ? t("quiz.attempt.correct", { count: correct, total }) : undefined;
	const status = timedOut
		? t("quiz.attempt.timed-out")
		: passed === true
			? t("quiz.footer.passed")
			: passed === false
				? t("quiz.footer.failed")
				: undefined;

	const sentences: QuizFact[] = [];
	if (settings?.countOfCorrectAnswers !== undefined)
		sentences.push({ label: t("quiz.attempt.fact.passing"), value: String(settings.countOfCorrectAnswers) });
	if (attemptsLeft !== null)
		sentences.push({ label: t("quiz.attempt.fact.attempts-left"), value: String(attemptsLeft) });

	return {
		title: status && score ? t("quiz.attempt.outcome", { status, score }) : (status ?? score),
		subtitle: sentences.length ? sentences : undefined,
		tone: passed === true ? "success" : passed === false || timedOut ? "error" : "neutral",
		icon: timedOut ? "timer-off" : passed === true ? "circle-check" : passed === false ? "circle-x" : "list-checks",
	};
};
