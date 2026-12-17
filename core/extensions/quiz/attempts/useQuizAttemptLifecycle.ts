import type ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import { useGetApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import ErrorConfirmService from "@ext/errorHandlers/client/ErrorConfirmService";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import ErrorCode from "@ext/errorHandlers/model/ErrorCode";
import type { QuestionsStoreApi } from "@ext/markdown/elements/question/render/logic/QuestionsProvider";
import type { QuizDraftHandle } from "@ext/quiz/hooks/useQuizDraft";
import { quizAttemptSchema } from "@ext/quiz/logic/quizResponseSchemas";
import type { QuizSettings } from "@ext/quiz/models/types";
import { useEffect, useMemo } from "react";
import { createQuizAttemptSession, type QuizAttemptTransport } from "./attemptState";
import { readerStateSchema, requestQuizAttempt, submitResponseSchema } from "./quizAttemptRequest";

const createTransport = (api: ApiUrlCreator): QuizAttemptTransport => ({
	load: (signal) => requestQuizAttempt(api.isAnsweredTest(), readerStateSchema, signal),
	start: (signal) => requestQuizAttempt(api.startQuizAttempt(), quizAttemptSchema, signal, {}),
	save: (attemptId, answers, signal) =>
		requestQuizAttempt(api.saveQuizAttempt(), quizAttemptSchema, signal, { attemptId, answers }),
	submit: (answers, attemptId, signal) =>
		requestQuizAttempt(api.getAnswers(), submitResponseSchema, signal, {
			answers,
			...(attemptId !== undefined && { attemptId }),
		}),
});
const notifyUnexpected = (error: unknown) =>
	ErrorConfirmService.notify(new DefaultError(null, error as Error, { errorCode: ErrorCode.CommandFailed }));

export const useQuizAttemptLifecycle = (
	questions: QuestionsStoreApi,
	settings: QuizSettings,
	draft: QuizDraftHandle,
	enabled: boolean,
) => {
	const getApi = useGetApiUrlCreator();
	const options = useMemo(
		() => ({
			questions,
			settings,
			draft,
			transport: createTransport(getApi()),
			onUnexpectedError: notifyUnexpected,
		}),
		[questions, settings, draft, getApi],
	);
	const session = useMemo(() => createQuizAttemptSession(options), [options]);
	useEffect(() => {
		if (enabled) void session.load();
		const resync = () => {
			if (enabled) void session.resync();
		};
		window.addEventListener("online", resync);
		window.addEventListener("focus", resync);
		window.addEventListener("pageshow", resync);
		return () => {
			window.removeEventListener("online", resync);
			window.removeEventListener("focus", resync);
			window.removeEventListener("pageshow", resync);
			session.dispose();
		};
	}, [session, enabled]);
	return session;
};
