import { createQuestionsStore, type StoredQuestion } from "@ext/markdown/elements/question/render/logic/QuestionsStore";
import { QuizRequestError } from "@ext/quiz/logic/QuizRequestError";
import type { QuizAttemptState, QuizReaderState, QuizSettings } from "@ext/quiz/models/types";
import { createQuizAttemptSession, type QuizAttemptTransport } from "./attemptState";

const question: StoredQuestion = {
	id: "q",
	title: "Q",
	order: 0,
	type: "one",
	selectedAnswers: {},
	answers: { a: { id: "a", value: false }, b: { id: "b", value: false } },
};
const attempt: QuizAttemptState = {
	attemptId: 7,
	remainingSeconds: 40,
	timeLimitSeconds: 60,
	draft: [{ questionId: "q", answersIds: { a: true } }],
	attemptsLeft: 2,
};
const ready: QuizReaderState = { supportsAttempts: true, attempt: null, result: null, attemptsLeft: 2 };
const result = { passed: false, questions: [], selectedAnswers: [], timedOut: true, attemptsLeft: 1 };
const deferred = <T>() => {
	let resolve: (value: T) => void;
	const promise = new Promise<T>((done) => {
		resolve = done;
	});
	return { promise, resolve };
};
const setup = (settings: QuizSettings = { timeLimit: 1 }) => {
	const questions = createQuestionsStore({ q: question });
	const transport: QuizAttemptTransport = {
		load: jest.fn(async () => ready),
		start: jest.fn(async () => attempt),
		save: jest.fn(async () => attempt),
		submit: jest.fn(async () => result),
	};
	const draft = { read: jest.fn(() => null), remove: jest.fn(), watch: () => () => {} };
	const onUnexpectedError = jest.fn();
	const session = createQuizAttemptSession({ questions, settings, transport, draft, onUnexpectedError });
	return { session, questions, transport, draft, onUnexpectedError };
};

describe("reader attempt lifecycle", () => {
	for (const mode of ["test", "survey"] as const) {
		test(`${mode} blocks retake while the accepted submission's counter is still loading`, async () => {
			const { session, transport } = setup({ mode, canRetake: true, maxAttempts: 2 });
			const accepted = { passed: null, questions: [], selectedAnswers: [] };
			const pending = deferred<QuizReaderState>();
			jest.mocked(transport.submit).mockResolvedValue(accepted);
			jest.mocked(transport.load).mockResolvedValueOnce(ready).mockReturnValueOnce(pending.promise);
			await session.load();
			const submitting = session.submit();
			await Promise.resolve();
			expect(session.store.getState()).toMatchObject({ phase: "loading", submitReason: null });
			session.retake();
			await session.submit();
			expect(transport.submit).toHaveBeenCalledTimes(1);
			pending.resolve({ ...ready, result: accepted, attemptsLeft: 0 });
			await submitting;
			expect(session.store.getState()).toMatchObject({ phase: "finished", attemptsLeft: 0 });
			session.dispose();
		});

		test.each([0, 1])(
			`${mode} reconciles authoritative remaining count %s after accepted untimed submission`,
			async (attemptsLeft) => {
				const { session, transport } = setup({ mode, canRetake: true, maxAttempts: 2 });
				const accepted = { passed: null, questions: [], selectedAnswers: [] };
				jest.mocked(transport.submit).mockResolvedValue(accepted);
				jest.mocked(transport.load)
					.mockResolvedValueOnce(ready)
					.mockResolvedValueOnce({ ...ready, result: accepted, attemptsLeft });
				await session.load();
				await session.submit();
				expect(session.store.getState()).toMatchObject({
					phase: "finished",
					attemptsLeft,
					submitReason: null,
					busy: false,
				});
				expect(transport.load).toHaveBeenCalledTimes(2);
				expect(transport.submit).toHaveBeenCalledTimes(1);
				session.dispose();
			},
		);

		test.each(["offline", "unexpected"] as const)(
			`${mode} retries only state reading after an accepted submission and %s reconciliation failure`,
			async (failure) => {
				const { session, transport, questions, onUnexpectedError } = setup({
					mode,
					canRetake: true,
					maxAttempts: 2,
				});
				const accepted = { passed: null, questions: [], selectedAnswers: [] };
				const error =
					failure === "offline" ? new QuizRequestError("offline") : new Error("broken state reader");
				jest.mocked(transport.submit).mockResolvedValue(accepted);
				jest.mocked(transport.load)
					.mockResolvedValueOnce(ready)
					.mockRejectedValueOnce(error)
					.mockResolvedValue({ ...ready, result: accepted, attemptsLeft: 1 });
				await session.load();
				await session.submit();
				expect(session.store.getState()).toMatchObject({
					phase: failure === "offline" ? "error" : "loading",
					submitReason: null,
					busy: false,
					result: accepted,
				});
				expect(questions.getState().state.type).toBe("loading");
				if (failure === "unexpected") expect(onUnexpectedError).toHaveBeenCalledWith(error);
				else expect(session.store.getState().errorCode).toBe("offline");
				session.retake();
				await session.submit();
				expect(transport.submit).toHaveBeenCalledTimes(1);
				await session.resync();
				expect(session.store.getState()).toMatchObject({
					phase: "finished",
					attemptsLeft: 1,
					submitReason: null,
				});
				expect(transport.submit).toHaveBeenCalledTimes(1);
				expect(transport.load).toHaveBeenCalledTimes(3);
				session.dispose();
			},
		);
	}

	test("loading becomes ready without starting or exposing editable timed questions", async () => {
		const { session, questions, transport } = setup();
		expect(session.store.getState().phase).toBe("loading");
		await session.load();
		expect(session.store.getState().phase).toBe("ready");
		expect(questions.getState().state.type).toBe("loading");
		expect(transport.start).not.toHaveBeenCalled();
		session.dispose();
	});
	test("resume restores server answers over local retake and activates on load", async () => {
		const { session, questions, transport, draft } = setup();
		jest.mocked(transport.load).mockResolvedValue({ ...ready, attempt });
		draft.read.mockReturnValue({ answers: { q: { b: true } }, retake: true } as never);
		await session.load();
		expect(session.store.getState().phase).toBe("active");
		expect(questions.getState().questions.q.selectedAnswers).toEqual({ a: true });
		expect(questions.getState().state.type).toBe("answering");
		expect(transport.start).not.toHaveBeenCalled();
		session.dispose();
	});
	test("first start is single flight and activates its server draft", async () => {
		const { session, transport, questions } = setup();
		const pending = deferred<QuizAttemptState>();
		jest.mocked(transport.start).mockReturnValue(pending.promise);
		await session.load();
		const first = session.start();
		const second = session.start();
		pending.resolve(attempt);
		await Promise.all([first, second]);
		expect(transport.start).toHaveBeenCalledTimes(1);
		expect(session.store.getState()).toMatchObject({ phase: "active", attempt, attemptsLeft: 2 });
		expect(questions.getState().questions.q.selectedAnswers).toEqual({ a: true });
		session.dispose();
	});
	test.each([
		[{ ...ready, attemptsLeft: 0 }, "exhausted"],
		[{ ...ready, supportsAttempts: false }, "unsupported"],
		[{ ...ready, result }, "finished"],
	])("maps reader state without losing an empty saved result", async (reader, phase) => {
		const { session, transport, questions } = setup();
		jest.mocked(transport.load).mockResolvedValue(reader);
		await session.load();
		expect(session.store.getState().phase).toBe(phase);
		expect(questions.getState().state.type).toBe(phase === "finished" ? "finished" : "loading");
		session.dispose();
	});
	test("a load failure blocks restricted forms and preserves the safe error code", async () => {
		const { session, transport, questions } = setup();
		jest.mocked(transport.load).mockRejectedValue(new QuizRequestError("offline"));
		await session.load();
		expect(session.store.getState()).toMatchObject({ phase: "error", errorCode: "offline" });
		expect(questions.getState().state.type).toBe("loading");
		session.dispose();
	});
	test("unknown load failures reach the generic handler and never enable answers", async () => {
		const { session, transport, questions, onUnexpectedError } = setup();
		const error = new Error("programming failure");
		jest.mocked(transport.load).mockRejectedValue(error);
		await session.load();
		expect(onUnexpectedError).toHaveBeenCalledWith(error);
		expect(questions.getState().state.type).toBe("loading");
		expect(session.store.getState().errorCode).toBeNull();
		session.dispose();
	});
	test("unlimited forms retain their local draft", async () => {
		const { session, questions, draft } = setup({});
		draft.read.mockReturnValue({ answers: { q: { b: true } }, retake: false } as never);
		await session.load();
		expect(questions.getState().questions.q.selectedAnswers).toEqual({ b: true });
		expect(questions.getState().state.type).toBe("answering");
		session.dispose();
	});
	test("removed attempt resets selections instead of resurrecting a local draft", async () => {
		const { session, transport, questions } = setup();
		jest.mocked(transport.load)
			.mockResolvedValueOnce({ ...ready, attempt })
			.mockResolvedValue(ready);
		await session.load();
		questions.getState().selectAnswer("q", "b", true);
		await session.load();
		expect(session.store.getState().phase).toBe("ready");
		expect(questions.getState().questions.q.selectedAnswers).toEqual({});
		session.dispose();
	});
	test("late reader state cannot mutate an unmounted session", async () => {
		const { session, transport, questions } = setup();
		const pending = deferred<QuizReaderState>();
		jest.mocked(transport.load).mockReturnValue(pending.promise);
		const loading = session.load();
		session.dispose();
		pending.resolve({ ...ready, attempt });
		await loading;
		expect(questions.getState().questions.q.selectedAnswers).toEqual({});
		expect(session.store.getState().phase).toBe("loading");
	});
	test("submission passes attempt id and consumes persisted empty result", async () => {
		const { session, transport, questions } = setup();
		await session.load();
		await session.start();
		await session.submit();
		expect(transport.submit).toHaveBeenCalledWith(
			[{ questionId: "q", answersIds: { a: true } }],
			7,
			expect.any(AbortSignal),
		);
		expect(session.store.getState()).toMatchObject({ phase: "finished", attempt: null, attemptsLeft: 1, result });
		expect(questions.getState().state.type).toBe("finished");
		session.dispose();
	});
	test("submit conflicts consume refreshed reader state without generic notification", async () => {
		const { session, transport, onUnexpectedError } = setup();
		jest.mocked(transport.submit).mockResolvedValue({
			alreadyAnswered: true,
			readerState: { ...ready, attemptsLeft: 0 },
			passed: null,
			questions: [],
		});
		await session.load();
		await session.start();
		await session.submit();
		expect(session.store.getState().phase).toBe("exhausted");
		expect(onUnexpectedError).not.toHaveBeenCalled();
		session.dispose();
	});
});

describe("reader transitions racing newer state", () => {
	test("an authoritative null submit counter clears the old finite limit", async () => {
		const { session, transport } = setup();
		jest.mocked(transport.submit).mockResolvedValue({ ...result, attemptsLeft: null });
		await session.load();
		await session.start();
		await session.submit();
		expect(session.store.getState().attemptsLeft).toBeNull();
		session.dispose();
	});
	test("a pending start cannot resurrect an attempt after a newer state read", async () => {
		const { session, transport, questions } = setup();
		const pending = deferred<QuizAttemptState>();
		jest.mocked(transport.start).mockReturnValue(pending.promise);
		await session.load();
		const starting = session.start();
		jest.mocked(transport.load).mockResolvedValue({ ...ready, attemptsLeft: 0 });
		await session.load();
		pending.resolve(attempt);
		await starting;
		expect(session.store.getState().phase).toBe("exhausted");
		expect(session.store.getState().attempt).toBeNull();
		expect(questions.getState().questions.q.selectedAnswers).toEqual({});
		session.dispose();
	});
	test("untimed retake shows a fresh form and a subsequent submission replaces the old result", async () => {
		const { session, transport, questions } = setup({ canRetake: true, maxAttempts: 2 });
		jest.mocked(transport.load).mockResolvedValue({ ...ready, result });
		await session.load();
		session.retake();
		expect(session.store.getState().phase).toBe("active");
		expect(questions.getState().state.type).toBe("answering");
		await session.submit();
		expect(session.store.getState().phase).toBe("finished");
		session.dispose();
	});
});

test("a completed retake cannot restore its still-pending local draft over the submission result", async () => {
	const { session, transport, draft, questions } = setup({ canRetake: true });
	jest.mocked(transport.load).mockResolvedValue({ ...ready, result });
	await session.load();
	session.retake();
	draft.read.mockReturnValue({
		answers: { q: { b: true } },
		retake: true,
		previousResult: questions.getState().fingerprintResult(result),
	} as never);
	await session.submit();
	expect(session.store.getState().phase).toBe("finished");
	expect(questions.getState().state.type).toBe("finished");
	expect(questions.getState().questions.q.selectedAnswers).toEqual({});
	session.dispose();
});

test("a failed submit retains the unsaved revision for the server draft retry", async () => {
	jest.useFakeTimers();
	const { session, transport, questions } = setup();
	await session.load();
	await session.start();
	questions.getState().selectAnswer("q", "b", true);
	jest.mocked(transport.submit).mockRejectedValue(new QuizRequestError("offline"));
	await session.submit();
	session.retryDraft();
	await jest.advanceTimersByTimeAsync(1000);
	expect(transport.save).toHaveBeenCalledWith(
		7,
		[{ questionId: "q", answersIds: { b: true } }],
		expect.any(AbortSignal),
	);
	expect(session.store.getState().draftStatus).toBe("saved");
	session.dispose();
	jest.useRealTimers();
});

describe("failed submit recovery after earlier server saves", () => {
	beforeEach(() => jest.useFakeTimers());
	afterEach(() => jest.useRealTimers());
	test("A to saved B to pending A retries A after submit fails", async () => {
		const { session, transport, questions } = setup();
		let serverDraft = attempt.draft;
		jest.mocked(transport.save).mockImplementation(async (_attemptId, answers) => {
			serverDraft = answers;
			return { ...attempt, draft: answers };
		});
		await session.load();
		await session.start();
		questions.getState().selectAnswer("q", "b", true);
		await jest.advanceTimersByTimeAsync(1000);
		expect(serverDraft).toEqual([{ questionId: "q", answersIds: { b: true } }]);
		expect(session.store.getState().draftStatus).toBe("saved");
		questions.getState().selectAnswer("q", "a", true);
		jest.mocked(transport.submit).mockRejectedValue(new QuizRequestError("offline"));
		await session.submit();
		session.retryDraft();
		await jest.advanceTimersByTimeAsync(0);
		expect(transport.save).toHaveBeenCalledTimes(2);
		expect(jest.mocked(transport.save).mock.calls[1][1]).toEqual([{ questionId: "q", answersIds: { a: true } }]);
		expect(serverDraft).toEqual([{ questionId: "q", answersIds: { a: true } }]);
		expect(session.store.getState()).toMatchObject({ draftStatus: "saved", attemptsLeft: 2 });
		session.dispose();
	});
	test("possibly accepted B with an aborted response does not suppress recovery A or acknowledge it early", async () => {
		const { session, transport, questions } = setup();
		const first = deferred<QuizAttemptState>();
		const recovery = deferred<QuizAttemptState>();
		let serverDraft = attempt.draft;
		jest.mocked(transport.save)
			.mockImplementationOnce((_attemptId, answers) => {
				serverDraft = answers;
				return first.promise;
			})
			.mockImplementationOnce((_attemptId, answers) => {
				serverDraft = answers;
				return recovery.promise;
			});
		await session.load();
		await session.start();
		questions.getState().selectAnswer("q", "b", true);
		await jest.advanceTimersByTimeAsync(1000);
		expect(serverDraft).toEqual([{ questionId: "q", answersIds: { b: true } }]);
		questions.getState().selectAnswer("q", "a", true);
		jest.mocked(transport.submit).mockRejectedValue(new QuizRequestError("offline"));
		await session.submit();
		expect(jest.mocked(transport.save).mock.calls[0][2].aborted).toBe(true);
		session.retryDraft();
		await jest.advanceTimersByTimeAsync(0);
		expect(transport.save).toHaveBeenCalledTimes(2);
		expect(jest.mocked(transport.save).mock.calls[1][1]).toEqual([{ questionId: "q", answersIds: { a: true } }]);
		expect(serverDraft).toEqual([{ questionId: "q", answersIds: { a: true } }]);
		first.resolve({ ...attempt, draft: [{ questionId: "q", answersIds: { b: true } }] });
		await jest.advanceTimersByTimeAsync(0);
		expect(session.store.getState().draftStatus).toBe("saving");
		recovery.resolve({ ...attempt, draft: serverDraft });
		await jest.advanceTimersByTimeAsync(0);
		expect(session.store.getState()).toMatchObject({ draftStatus: "saved", attemptsLeft: 2 });
		expect(questions.getState().questions.q.selectedAnswers).toEqual({ a: true });
		session.dispose();
	});
});

describe("deadline and shared submission", () => {
	beforeEach(() => jest.useFakeTimers());
	afterEach(() => jest.useRealTimers());
	test("zero and manual click send fresh pending answers once and block required inputs", async () => {
		const { session, transport, questions } = setup();
		jest.mocked(transport.start).mockResolvedValue({ ...attempt, remainingSeconds: 1, draft: [] });
		const pending = deferred<typeof result>();
		jest.mocked(transport.submit).mockReturnValue(pending.promise);
		await session.load();
		await session.start();
		questions.getState().selectAnswer("q", "b", true);
		jest.advanceTimersByTime(1000);
		void session.submit();
		expect(transport.submit).toHaveBeenCalledTimes(1);
		expect(transport.submit).toHaveBeenCalledWith(
			[{ questionId: "q", answersIds: { b: true } }],
			7,
			expect.any(AbortSignal),
		);
		expect(transport.save).not.toHaveBeenCalled();
		expect(questions.getState().state.type).toBe("checking");
		pending.resolve(result);
		await Promise.resolve();
		expect(session.store.getState().phase).toBe("finished");
		session.dispose();
	});
	test("a hung save is aborted without holding timeout submit and cannot replace its result", async () => {
		const { session, transport, questions } = setup();
		jest.mocked(transport.start).mockResolvedValue({ ...attempt, remainingSeconds: 2 });
		const save = deferred<QuizAttemptState>();
		jest.mocked(transport.save).mockReturnValue(save.promise);
		await session.load();
		await session.start();
		questions.getState().selectAnswer("q", "b", true);
		await jest.advanceTimersByTimeAsync(1000);
		const signal = jest.mocked(transport.save).mock.calls[0][2];
		questions.getState().selectAnswer("q", "a", true);
		await jest.advanceTimersByTimeAsync(1000);
		expect(signal.aborted).toBe(true);
		expect(transport.submit).toHaveBeenCalledWith(
			[{ questionId: "q", answersIds: { a: true } }],
			7,
			expect.any(AbortSignal),
		);
		expect(session.store.getState().phase).toBe("finished");
		save.resolve({ ...attempt, remainingSeconds: 50 });
		await Promise.resolve();
		expect(session.store.getState()).toMatchObject({ phase: "finished", result, attempt: null });
		session.dispose();
	});
	test("lost timeout response stays frozen and retries the same id for the same persisted result", async () => {
		const { session, transport, questions } = setup({});
		jest.mocked(transport.load).mockResolvedValue({
			...ready,
			attempt: { ...attempt, remainingSeconds: 1 },
			attemptsLeft: 0,
		});
		jest.mocked(transport.submit).mockRejectedValueOnce(new QuizRequestError("offline")).mockResolvedValue(result);
		await session.load();
		await jest.advanceTimersByTimeAsync(1000);
		expect(session.store.getState()).toMatchObject({ submitReason: "timeout", errorCode: "offline", busy: false });
		expect(questions.getState().state.type).toBe("loading");
		await jest.advanceTimersByTimeAsync(5000);
		expect(transport.submit).toHaveBeenCalledTimes(1);
		expect(transport.save).not.toHaveBeenCalled();
		await session.submit();
		expect(jest.mocked(transport.submit).mock.calls.map((call) => call[1])).toEqual([7, 7]);
		expect(session.store.getState()).toMatchObject({ phase: "finished", result });
		session.dispose();
	});
	test("clock ticks do not notify QuestionsStore or reset Continue's server anchor", async () => {
		const { session, transport, questions } = setup();
		jest.mocked(transport.load).mockResolvedValue({ ...ready, attempt });
		await session.load();
		await jest.advanceTimersByTimeAsync(10000);
		const notify = jest.fn();
		questions.subscribe(notify);
		await jest.advanceTimersByTimeAsync(5000);
		expect(session.clock.store.getState()).toMatchObject({ remainingSeconds: 25, totalSeconds: 60 });
		expect(notify).not.toHaveBeenCalled();
		session.dispose();
	});
	test("wake with unchanged saved answers keeps saved status and does not save again", async () => {
		const { session, transport } = setup();
		await session.load();
		await session.start();
		jest.mocked(transport.load).mockResolvedValue({ ...ready, attempt });
		const statuses: string[] = [];
		const unsubscribe = session.store.subscribe((state) => statuses.push(state.draftStatus));
		try {
			await session.resync();
			await jest.advanceTimersByTimeAsync(1500);
			expect(statuses).not.toContain("pending");
			expect(statuses).not.toContain("saving");
			expect(session.store.getState().draftStatus).toBe("saved");
			expect(transport.save).not.toHaveBeenCalled();
		} finally {
			unsubscribe();
			session.dispose();
		}
	});

	test("wake acknowledges local answers already persisted on the server", async () => {
		const { session, transport, questions } = setup();
		await session.load();
		await session.start();
		questions.getState().selectAnswer("q", "b", true);
		expect(session.store.getState().draftStatus).toBe("pending");
		jest.mocked(transport.load).mockResolvedValue({
			...ready,
			attempt: { ...attempt, draft: [{ questionId: "q", answersIds: { b: true } }] },
		});
		try {
			await session.resync();
			await jest.advanceTimersByTimeAsync(1500);
			expect(session.store.getState().draftStatus).toBe("saved");
			expect(transport.save).not.toHaveBeenCalled();
		} finally {
			session.dispose();
		}
	});

	test("wake freezes editing, keeps unsaved selections for same attempt and accepts server clock/counter", async () => {
		const { session, transport, questions } = setup();
		await session.load();
		await session.start();
		questions.getState().selectAnswer("q", "b", true);
		const pending = deferred<QuizReaderState>();
		jest.mocked(transport.load).mockReturnValue(pending.promise);
		const waking = session.resync();
		expect(questions.getState().state.type).toBe("paused");
		pending.resolve({ ...ready, attempt: { ...attempt, remainingSeconds: 12 }, attemptsLeft: 0 });
		await waking;
		expect(questions.getState().questions.q.selectedAnswers).toEqual({ b: true });
		expect(questions.getState().state.type).toBe("answering");
		expect(session.clock.store.getState()).toMatchObject({ remainingSeconds: 12, totalSeconds: 60 });
		expect(session.store.getState()).toMatchObject({ phase: "active", attemptsLeft: 0 });
		await jest.advanceTimersByTimeAsync(1000);
		expect(transport.save).toHaveBeenCalledWith(
			7,
			[{ questionId: "q", answersIds: { b: true } }],
			expect.any(AbortSignal),
		);
		session.dispose();
	});
	test("failed wake remains read-only and a later successful wake preserves the active local edit", async () => {
		const { session, transport, questions } = setup();
		await session.load();
		await session.start();
		questions.getState().selectAnswer("q", "b", true);
		jest.mocked(transport.load)
			.mockRejectedValueOnce(new QuizRequestError("offline"))
			.mockResolvedValue({ ...ready, attempt });
		await session.resync();
		expect(questions.getState().state.type).toBe("paused");
		await session.resync();
		expect(session.store.getState().phase).toBe("active");
		expect(questions.getState().questions.q.selectedAnswers).toEqual({ b: true });
		session.dispose();
	});
	test("returning after grace accepts the server result and never resurrects the old local input", async () => {
		const { session, transport, questions } = setup();
		await session.load();
		await session.start();
		questions.getState().selectAnswer("q", "b", true);
		jest.mocked(transport.load).mockResolvedValue({ ...ready, attempt: null, result, attemptsLeft: 0 });
		await session.resync();
		expect(session.store.getState()).toMatchObject({ phase: "finished", result, attempt: null });
		expect(questions.getState().questions.q.selectedAnswers).toEqual({});
		await jest.advanceTimersByTimeAsync(60000);
		expect(transport.submit).not.toHaveBeenCalled();
		expect(transport.save).not.toHaveBeenCalled();
		session.dispose();
	});
});

describe("resume and retry deadline edges", () => {
	beforeEach(() => jest.useFakeTimers());
	afterEach(() => jest.useRealTimers());
	test.each([0, 1])("resume at %i seconds submits its server draft without Continue", async (remainingSeconds) => {
		const { session, transport } = setup();
		jest.mocked(transport.load).mockResolvedValue({ ...ready, attempt: { ...attempt, remainingSeconds } });
		await session.load();
		await jest.advanceTimersByTimeAsync(1000);
		expect(transport.start).not.toHaveBeenCalled();
		expect(transport.submit).toHaveBeenCalledWith(
			[{ questionId: "q", answersIds: { a: true } }],
			7,
			expect.any(AbortSignal),
		);
		expect(session.store.getState().phase).toBe("finished");
		session.dispose();
	});
	test("a timed terminal response remains terminal when the source has cleared its timer", async () => {
		const { session, transport } = setup({});
		jest.mocked(transport.load).mockResolvedValue({ ...ready, attempt: { ...attempt, remainingSeconds: 0 } });
		await session.load();
		await Promise.resolve();
		await session.submit();
		expect(transport.submit).toHaveBeenCalledTimes(1);
		expect(session.store.getState().phase).toBe("finished");
		session.dispose();
	});
	test("a successful resync keeps a failed timeout retry visible and read-only", async () => {
		const { session, transport, questions } = setup();
		jest.mocked(transport.load).mockResolvedValue({ ...ready, attempt: { ...attempt, remainingSeconds: 0 } });
		jest.mocked(transport.submit).mockRejectedValue(new QuizRequestError("offline"));
		await session.load();
		await Promise.resolve();
		await session.resync();
		expect(session.store.getState()).toMatchObject({ submitReason: "timeout", errorCode: "offline" });
		expect(questions.getState().state.type).toBe("paused");
		expect(transport.submit).toHaveBeenCalledTimes(1);
		session.dispose();
	});
});

test("manual submit keeps displaying elapsed server time while its response is pending", async () => {
	jest.useFakeTimers();
	const { session, transport } = setup();
	const pending = deferred<typeof result>();
	jest.mocked(transport.submit).mockReturnValue(pending.promise);
	await session.load();
	await session.start();
	const submitting = session.submit();
	await jest.advanceTimersByTimeAsync(5000);
	expect(session.clock.store.getState().remainingSeconds).toBe(35);
	await jest.advanceTimersByTimeAsync(40000);
	expect(session.clock.store.getState().expired).toBe(true);
	expect(transport.submit).toHaveBeenCalledTimes(1);
	pending.resolve(result);
	await submitting;
	session.dispose();
	jest.useRealTimers();
});
