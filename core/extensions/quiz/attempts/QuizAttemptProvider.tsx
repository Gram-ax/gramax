import type { QuestionsStoreApi } from "@ext/markdown/elements/question/render/logic/QuestionsProvider";
import { useQuizDraft } from "@ext/quiz/hooks/useQuizDraft";
import type { QuizSettings } from "@ext/quiz/models/types";
import { createContext, type ReactNode, useContext } from "react";
import { useStore } from "zustand";
import { useStoreWithEqualityFn } from "zustand/traditional";
import type { AttemptClockState } from "./attemptClock";
import type { AttemptState, QuizAttemptSession } from "./attemptState";
import { useQuizAttemptLifecycle } from "./useQuizAttemptLifecycle";

const QuizAttemptContext = createContext<QuizAttemptSession | null>(null);
const QuizAttemptScopeContext = createContext<string | null>(null);
export const useQuizAttemptScope = () => useContext(QuizAttemptScopeContext);
export const useQuizAttempt = () => {
	const session = useContext(QuizAttemptContext);
	if (!session) throw new Error("useQuizAttempt must be used within QuestionsProvider");
	return session;
};
export const useQuizAttemptState = <T,>(selector: (state: AttemptState) => T, equal?: (a: T, b: T) => boolean) =>
	useStoreWithEqualityFn(useQuizAttempt().store, selector, equal);
export const useQuizAttemptClock = <T,>(selector: (state: AttemptClockState) => T): T =>
	useStore(useQuizAttempt().clock.store, selector);

export const QuizAttemptProvider = ({
	children,
	questions,
	path,
	settings,
	enabled,
	scope,
}: {
	children: ReactNode;
	questions: QuestionsStoreApi;
	path: string;
	settings: QuizSettings;
	enabled: boolean;
	scope: string | null;
}) => {
	const draft = useQuizDraft(path, enabled);
	const session = useQuizAttemptLifecycle(questions, settings, draft, enabled);
	return (
		<QuizAttemptScopeContext.Provider value={scope}>
			<QuizAttemptContext.Provider value={session}>{children}</QuizAttemptContext.Provider>
		</QuizAttemptScopeContext.Provider>
	);
};
