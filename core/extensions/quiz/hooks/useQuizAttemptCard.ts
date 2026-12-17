import ArticlePropsService from "@core-ui/ContextServices/ArticleProps";
import t from "@ext/localization/locale/translate";
import { useQuestionsStore } from "@ext/markdown/elements/question/render/logic/QuestionsProvider";
import {
	useQuizAttempt,
	useQuizAttemptClock,
	useQuizAttemptScope,
	useQuizAttemptState,
} from "@ext/quiz/attempts/QuizAttemptProvider";
import { useQuizLimits } from "@ext/quiz/hooks/useQuizLimits";
import { useQuizOutcome } from "@ext/quiz/hooks/useQuizOutcome";
import { deriveAttemptCard } from "@ext/quiz/logic/deriveAttemptCard";
import { isAnswerable } from "@ext/quiz/logic/visibility";
import { useEffect, useRef, useState } from "react";
import { shallow } from "zustand/shallow";

const useLastMinuteAnnouncement = () => {
	const scope = useQuizAttemptScope();
	const attemptId = useQuizAttemptState((state) => state.attempt?.attemptId);
	const lastMinute = useQuizAttemptClock((state) => state.lastMinute);
	const [message, setMessage] = useState("");
	const announced = useRef(new Set<string>());
	useEffect(() => {
		if (!scope || !attemptId || !lastMinute) return;
		const key = JSON.stringify(["quiz-last-minute", scope, attemptId]);
		if (announced.current.has(key)) return;
		announced.current.add(key);
		if (window.sessionStorage.getItem(key)) return;
		window.sessionStorage.setItem(key, "1");
		setMessage(t("quiz.attempt.last-minute"));
	}, [scope, attemptId, lastMinute]);
	return message;
};

const useStartWithFocus = () => {
	const session = useQuizAttempt();
	const phase = useQuizAttemptState((state) => state.phase);
	const card = useRef<HTMLDivElement>(null);
	const pendingFocus = useRef(false);
	useEffect(() => {
		if (!pendingFocus.current || phase !== "active") return;
		pendingFocus.current = false;
		card.current?.focus({ preventScroll: true });
	}, [phase]);
	const start = async () => {
		pendingFocus.current = true;
		await session.start();
		if (session.store.getState().phase !== "active") pendingFocus.current = false;
	};
	return { card, start };
};

export const useQuizAttemptCard = () => {
	const state = useQuizAttemptState(
		({ phase, attempt, attemptsLeft, submitReason, errorCode, draftStatus, busy, result }) => ({
			phase,
			attempt,
			attemptsLeft,
			submitReason,
			errorCode,
			draftStatus,
			busy,
			result,
		}),
		shallow,
	);
	const total = useQuestionsStore((store) => Object.keys(store.questions).length);
	const answered = useQuestionsStore(
		(store) =>
			Object.values(store.questions).filter(
				(question) =>
					isAnswerable(store.visibility, question.id) && Object.keys(question.selectedAnswers).length,
			).length,
	);
	const limits = useQuizLimits();
	const outcome = useQuizOutcome();
	const announcement = useLastMinuteAnnouncement();
	const { card, start } = useStartWithFocus();
	const view = deriveAttemptCard({
		state,
		settings: ArticlePropsService.value?.quiz,
		limits,
		total,
		answered,
		outcome,
	});
	return view && { view, card, start, announcement, loading: state.phase === "loading", hasAttempt: !!state.attempt };
};
