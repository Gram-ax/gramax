import { useQuestionsStore } from "@ext/markdown/elements/question/render/logic/QuestionsProvider";
import type { QuestionsStore } from "@ext/markdown/elements/question/render/logic/QuestionsStore";
import type { QuizCorrect } from "@ext/markdown/elements/question/types";
import { isAnswerable } from "@ext/quiz/logic/visibility";
import { shallow } from "zustand/shallow";

export type QuizFooterState =
	| { kind: "loading" }
	| { kind: "answering" }
	| { kind: "sending" }
	| { kind: "sent"; sentAt?: number }
	| { kind: "scored"; percent: number; correct: number; total: number; passed: QuizCorrect }
	| { kind: "error" };

export const selectQuizFooterState = ({ state, questions, visibility }: QuestionsStore): QuizFooterState => {
	if (state.type === "loading") return { kind: "loading" };
	if (state.type === "answering") return { kind: "answering" };
	if (state.type === "checking") return { kind: "sending" };
	if (state.type === "error") return { kind: "error" };

	const scored = Object.values(questions).filter(
		(question) => typeof question.isCorrected === "boolean" && isAnswerable(visibility, question.id),
	);
	if (!scored.length) return { kind: "sent", sentAt: state.sentAt };

	const correct = scored.filter((question) => question.isCorrected).length;
	return {
		kind: "scored",
		percent: Math.round((correct / scored.length) * 100),
		correct,
		total: scored.length,
		passed: state.passed,
	};
};

export const useQuizFooterState = () => useQuestionsStore(selectQuizFooterState, shallow);
