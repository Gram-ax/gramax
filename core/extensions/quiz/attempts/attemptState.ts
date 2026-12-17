import type { CheckAnswer } from "@ext/markdown/elements/answer/types";
import type { QuestionsStoreApi } from "@ext/markdown/elements/question/render/logic/QuestionsProvider";
import type { QuizDraftHandle } from "@ext/quiz/hooks/useQuizDraft";
import type { QuizRequestErrorCode } from "@ext/quiz/logic/QuizRequestError";
import type {
	QuizAttemptState,
	QuizReaderState,
	QuizSettings,
	QuizSubmitResponse,
	StoredQuizResult,
} from "@ext/quiz/models/types";
import { createStore } from "zustand/vanilla";
import { createAttemptClock } from "./attemptClock";
import { bindAttemptDraftWriter, type DraftSaveStatus, getAttemptAnswers } from "./attemptDraftWriter";
import { getQuizRequestErrorCode, isAttemptConflict } from "./quizAttemptRequest";

export interface QuizAttemptTransport {
	load: (signal: AbortSignal) => Promise<QuizReaderState>;
	start: (signal: AbortSignal) => Promise<QuizAttemptState>;
	save: (attemptId: number, answers: CheckAnswer[], signal: AbortSignal) => Promise<QuizAttemptState>;
	submit: (answers: CheckAnswer[], attemptId: number | undefined, signal: AbortSignal) => Promise<QuizSubmitResponse>;
}

export type AttemptPhase = "loading" | "ready" | "active" | "exhausted" | "unsupported" | "finished" | "error";
export type AttemptSubmitReason = "manual" | "timeout";
export interface AttemptState {
	phase: AttemptPhase;
	attempt: QuizAttemptState | null;
	attemptsLeft: number | null;
	supportsAttempts: boolean;
	result: StoredQuizResult | null;
	errorCode: QuizRequestErrorCode | null;
	draftStatus: DraftSaveStatus;
	busy: boolean;
	submitReason: AttemptSubmitReason | null;
	syncing: boolean;
}
interface SessionOptions {
	questions: QuestionsStoreApi;
	settings: QuizSettings;
	transport: QuizAttemptTransport;
	draft: QuizDraftHandle;
	onUnexpectedError: (error: unknown) => void;
}

export const createQuizAttemptSession = ({
	questions,
	settings,
	transport,
	draft,
	onUnexpectedError,
}: SessionOptions) => {
	const timed = !!settings.timeLimit;
	const restricted = timed || !!settings.maxAttempts;
	const store = createStore<AttemptState>(() => ({
		phase: "loading",
		attempt: null,
		attemptsLeft: null,
		supportsAttempts: false,
		result: null,
		errorCode: null,
		draftStatus: "saved",
		busy: false,
		submitReason: null,
		syncing: false,
	}));
	const clock = createAttemptClock();
	let clockTimer: ReturnType<typeof setInterval> | null = null;
	const stopClockTimer = () => {
		if (clockTimer !== null) clearInterval(clockTimer);
		clockTimer = null;
	};
	const refreshClock = () => {
		clock.tick();
		const state = store.getState();
		if (
			clock.store.getState().expired &&
			state.attempt &&
			!state.busy &&
			!state.syncing &&
			state.submitReason !== "timeout"
		)
			void submit("timeout");
	};
	const anchorClock = (attempt: QuizAttemptState | null, receivedAt: number) => {
		stopClockTimer();
		if (!attempt) return clock.clear();
		clock.anchor(attempt, receivedAt);
		clockTimer = setInterval(refreshClock, 250);
	};
	const controller = new AbortController();
	let disposed = false;
	let loading = 0;
	let stopLocalDraft: (() => void) | null = null;
	const stopLocalWriter = () => {
		stopLocalDraft?.();
		stopLocalDraft = null;
	};
	const watchLocalDraft = () => {
		stopLocalWriter();
		stopLocalDraft = draft.watch();
	};
	let writer: ReturnType<typeof bindAttemptDraftWriter> | null = null;
	const stopWriter = () => {
		writer?.dispose();
		writer = null;
	};
	const blockQuestions = () => questions.getState().setState({ type: "loading" });
	const pauseQuestions = () => questions.getState().setState({ type: "paused" });
	const fail = (error: unknown) => {
		if (disposed) return;
		const code = getQuizRequestErrorCode(error);
		if (!code) {
			onUnexpectedError(error);
			return;
		}
		store.setState({ phase: code === "unsupported" ? "unsupported" : "error", errorCode: code });
	};
	const restoreLocal = (result: StoredQuizResult | null) => {
		let saved = draft.read();
		if (saved?.retake && result && saved.previousResult !== questions.getState().fingerprintResult(result)) {
			draft.remove();
			saved = null;
		}
		if (saved && (saved.retake || !result)) {
			questions.getState().restoreDraft(saved.answers, saved.retake, result ?? undefined);
			return true;
		}
		return false;
	};
	const applyReader = (reader: QuizReaderState, action: "load" | "start" | "submit" = "load") => {
		const previousAttempt = store.getState().attempt;
		const receivedAt = performance.now();
		anchorClock(reader.attempt, receivedAt);
		stopWriter();
		stopLocalWriter();
		store.setState({
			...reader,
			errorCode: null,
			draftStatus: "saved",
			submitReason: null,
			syncing: false,
		});
		if (restricted && !reader.supportsAttempts) {
			blockQuestions();
			store.setState({ phase: "unsupported" });
			return;
		}
		if (reader.attempt) {
			draft.remove();
			questions
				.getState()
				.restoreDraft(
					Object.fromEntries(reader.attempt.draft.map((answer) => [answer.questionId, answer.answersIds])),
					!!reader.result,
					reader.result ?? undefined,
				);
			store.setState({ phase: "active" });
			refreshClock();
			if (clock.store.getState().expired) blockQuestions();
			else {
				questions.getState().setState({ type: "answering" });
				armWriter();
			}
			return;
		}
		if (previousAttempt) {
			draft.remove();
			questions.getState().resetStore();
		}
		const exhausted = reader.attemptsLeft === 0;
		if (!timed && !exhausted) watchLocalDraft();
		if (action === "load" && !timed && !previousAttempt && !exhausted && restoreLocal(reader.result)) {
			store.setState({ phase: "active" });
			return;
		}
		if (reader.result) {
			draft.remove();
			questions.getState().restoreStoredAnswers(reader.result);
			store.setState({ phase: "finished" });
			return;
		}
		if (timed || exhausted) blockQuestions();
		else questions.getState().setState({ type: "answering" });
		store.setState({ phase: exhausted ? "exhausted" : timed ? "ready" : "active" });
	};
	const load = async () => {
		if (disposed) return;
		stopClockTimer();
		const request = ++loading;
		stopWriter();
		stopLocalWriter();
		blockQuestions();
		store.setState({ phase: "loading", errorCode: null, busy: false, syncing: false });
		try {
			const reader = await transport.load(controller.signal);
			if (disposed || request !== loading) return;
			applyReader(reader);
			refreshClock();
		} catch (error) {
			if (request === loading) fail(error);
		}
	};
	const armWriter = ({ saveCurrentDraft = false } = {}) => {
		stopWriter();
		const attempt = store.getState().attempt;
		if (!attempt) return;
		writer = bindAttemptDraftWriter({
			questions,
			attemptId: attempt.attemptId,
			initialAnswers: attempt.draft,
			saveCurrentDraft,
			save: transport.save,
			onStatus: (draftStatus) => store.setState({ draftStatus }),
			onConflict: () => void load(),
			onUnexpectedError,
		});
	};
	const resync = async () => {
		const state = store.getState();
		if (disposed || state.busy || state.syncing) return;
		if (!state.attempt) {
			if (state.phase === "error" || state.phase === "loading") {
				await load();
				return;
			}
			if (!restricted) {
				retryDraft();
				return;
			}
		}
		const request = ++loading;
		if (state.attempt) {
			stopClockTimer();
			stopWriter();
			pauseQuestions();
		}
		store.setState({ syncing: true, errorCode: null });
		try {
			const reader = await transport.load(controller.signal);
			if (disposed || request !== loading) return;
			if (!state.attempt || reader.attempt?.attemptId !== state.attempt.attemptId) {
				applyReader(reader);
			} else {
				const receivedAt = performance.now();
				store.setState({
					...reader,
					phase: "active",
					syncing: false,
					errorCode: state.submitReason === "timeout" ? state.errorCode : null,
				});
				anchorClock(reader.attempt, receivedAt);
				if (state.submitReason !== "timeout" && !clock.store.getState().expired) {
					questions.getState().setState({ type: "answering" });
					armWriter();
				}
			}
			refreshClock();
		} catch (error) {
			if (request === loading) fail(error);
		} finally {
			if (!disposed && request === loading) store.setState({ syncing: false });
		}
	};
	const start = async () => {
		const state = store.getState();
		if (disposed || state.busy || state.phase !== "ready") return;
		const request = ++loading;
		store.setState({ busy: true, errorCode: null });
		try {
			const attempt = await transport.start(controller.signal);
			if (disposed || request !== loading) return;
			applyReader(
				{ supportsAttempts: true, attempt, result: state.result, attemptsLeft: attempt.attemptsLeft },
				"start",
			);
		} catch (error) {
			if (disposed || request !== loading) return;
			if (isAttemptConflict(getQuizRequestErrorCode(error))) await load();
			else fail(error);
		} finally {
			if (!disposed && request === loading) store.setState({ busy: false });
		}
		if (!disposed && request === loading) refreshClock();
	};
	const submit = async (reason: AttemptSubmitReason = "manual") => {
		const state = store.getState();
		clock.tick();
		const timeout =
			!!state.attempt &&
			(reason === "timeout" || state.submitReason === "timeout" || clock.store.getState().expired);
		if (
			disposed ||
			state.busy ||
			state.syncing ||
			questions.getState().state.type === "finished" ||
			(!timeout && (restricted || state.attempt) && state.phase !== "active")
		)
			return;
		const request = ++loading;
		stopWriter();
		if (timeout) stopClockTimer();
		store.setState({ busy: true, errorCode: null, submitReason: timeout ? "timeout" : "manual" });
		questions.getState().setState({ type: "checking" });
		try {
			const result = await transport.submit(
				getAttemptAnswers(questions),
				state.attempt?.attemptId,
				controller.signal,
			);
			if (disposed || request !== loading) return;
			if ("readerState" in result) {
				applyReader(result.readerState, "submit");
				return;
			}
			applyReader(
				{
					supportsAttempts: state.supportsAttempts,
					attempt: null,
					result,
					attemptsLeft: result.attemptsLeft === undefined ? state.attemptsLeft : result.attemptsLeft,
				},
				"submit",
			);
			questions.getState().setState({ sentAt: Date.now() });
			if (restricted && state.supportsAttempts && result.attemptsLeft === undefined) await load();
		} catch (error) {
			if (disposed || request !== loading) return;
			const code = getQuizRequestErrorCode(error);
			if (isAttemptConflict(code)) {
				await load();
				return;
			}
			if (!code) {
				onUnexpectedError(error);
				return;
			}
			store.setState({ errorCode: code });
			clock.tick();
			if (timeout || clock.store.getState().expired) {
				stopClockTimer();
				store.setState({ submitReason: "timeout" });
				blockQuestions();
			} else {
				questions.getState().setState({ type: "error" });
				armWriter({ saveCurrentDraft: true });
			}
		} finally {
			if (!disposed && request === loading) store.setState({ busy: false });
		}
	};
	const retake = () => {
		const state = store.getState();
		if (disposed || state.busy || state.phase !== "finished" || state.attemptsLeft === 0 || !settings.canRetake)
			return;
		draft.remove();
		questions.getState().resetStore();
		if (timed) blockQuestions();
		else watchLocalDraft();
		store.setState({ phase: timed ? "ready" : "active", errorCode: null });
	};
	const showResult = () => {
		const state = store.getState();
		if (disposed || state.busy || state.attempt || !state.result) return;
		stopLocalWriter();
		draft.remove();
		questions.getState().restoreStoredAnswers(state.result);
		store.setState({ phase: "finished", errorCode: null });
	};
	const cancelRetake = () => {
		if (store.getState().attempt || !questions.getState().previousResult) return;
		showResult();
	};

	const dispose = () => {
		disposed = true;
		stopClockTimer();
		loading++;
		stopWriter();
		stopLocalWriter();
		controller.abort();
	};
	const retryDraft = () => writer?.retry();
	return {
		store,
		clock,
		load,
		resync,
		start,
		submit,
		retake,
		retryDraft,
		cancelRetake,
		hasLocalDraft: () => !store.getState().attempt && draft.read() !== null,
		dispose,
	};
};
export type QuizAttemptSession = ReturnType<typeof createQuizAttemptSession>;
