import { useQuestionsStore } from "@ext/markdown/elements/question/render/logic/QuestionsProvider";
import type { QuestionsStore } from "@ext/markdown/elements/question/render/logic/QuestionsStore";
import type { QuizCorrect } from "@ext/markdown/elements/question/types";
import { useQuizAttemptState } from "@ext/quiz/attempts/QuizAttemptProvider";
import { isAnswerable } from "@ext/quiz/logic/visibility";
import { shallow } from "zustand/shallow";

export type QuizFooterState =
	| { kind: "loading" }
	| { kind: "answering" }
	| { kind: "sending" }
	| { kind: "sent"; sentAt?: number }
	| { kind: "scored"; correct: number; total: number; passed: QuizCorrect }
	| { kind: "timed-out" }
	| { kind: "error" };

export const selectQuizFooterState = ({ state, questions, visibility }: QuestionsStore): QuizFooterState => {
	if (state.type === "loading") return { kind: "loading" };
	if (state.type === "answering" || state.type === "paused") return { kind: "answering" };
	if (state.type === "checking") return { kind: "sending" };
	if (state.type === "error") return { kind: "error" };

	const scored = Object.values(questions).filter(
		(question) => typeof question.isCorrected === "boolean" && isAnswerable(visibility, question.id),
	);
	if (!scored.length) return { kind: "sent", sentAt: state.sentAt };

	const correct = scored.filter((question) => question.isCorrected).length;
	return {
		kind: "scored",
		correct,
		total: scored.length,
		passed: state.passed,
	};
};

export const useQuizFooterState = (): QuizFooterState => {
	const footer = useQuestionsStore(selectQuizFooterState, shallow);
	const result = useQuizAttemptState((state) => state.result);
	if ((footer.kind === "sent" || footer.kind === "scored") && result?.timedOut) return { kind: "timed-out" };
	return footer;
};
