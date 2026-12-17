import { createQuestionsStore, type StoredQuestion } from "@ext/markdown/elements/question/render/logic/QuestionsStore";
import { QuizRequestError } from "@ext/quiz/logic/QuizRequestError";
import type { QuizAttemptState } from "@ext/quiz/models/types";
import { bindAttemptDraftWriter } from "./attemptDraftWriter";

const attempt: QuizAttemptState = {
	attemptId: 7,
	remainingSeconds: 40,
	timeLimitSeconds: 60,
	draft: [],
	attemptsLeft: 2,
};
const question: StoredQuestion = {
	id: "q",
	title: "Q",
	order: 0,
	type: "text",
	answers: { a: { id: "a", value: "" } },
	selectedAnswers: {},
};
const setup = () => {
	const questions = createQuestionsStore({ q: question });
	questions.getState().setState({ type: "answering" });
	const save = jest.fn<Promise<QuizAttemptState>, [number, unknown, AbortSignal]>(async () => attempt);
	const onStatus = jest.fn();
	const onConflict = jest.fn();
	const onUnexpectedError = jest.fn();
	const writer = bindAttemptDraftWriter({
		questions,
		attemptId: 7,
		initialAnswers: [],
		save,
		onStatus,
		onConflict,
		onUnexpectedError,
	});
	const change = (value: string) => questions.getState().replaceSelectedAnswers("q", { a: value });
	return { questions, save, onStatus, onConflict, onUnexpectedError, writer, change };
};

describe("server draft writer", () => {
	beforeEach(() => jest.useFakeTimers());
	afterEach(() => jest.useRealTimers());
	test("debounces answer changes for one second and ignores focus/state changes", async () => {
		const { questions, save, onStatus, writer, change } = setup();
		questions.getState().setFocusedQuestion("q", "error");
		await jest.advanceTimersByTimeAsync(1000);
		expect(save).not.toHaveBeenCalled();
		change("first");
		await jest.advanceTimersByTimeAsync(700);
		change("second");
		await jest.advanceTimersByTimeAsync(999);
		expect(save).not.toHaveBeenCalled();
		await jest.advanceTimersByTimeAsync(1);
		expect(save).toHaveBeenCalledTimes(1);
		expect(save.mock.calls[0].slice(0, 2)).toEqual([7, [{ questionId: "q", answersIds: { a: "second" } }]]);
		expect(onStatus).toHaveBeenLastCalledWith("saved");
		writer.dispose();
	});
	test("keeps one save in flight and an old acknowledgement never marks newer answers saved", async () => {
		const { save, onStatus, writer, change } = setup();
		let finish: (value: QuizAttemptState) => void;
		save.mockImplementationOnce(
			() =>
				new Promise((resolve) => {
					finish = resolve;
				}),
		);
		change("first");
		await jest.advanceTimersByTimeAsync(1000);
		change("second");
		await jest.advanceTimersByTimeAsync(1000);
		expect(save).toHaveBeenCalledTimes(1);
		onStatus.mockClear();
		finish(attempt);
		await jest.advanceTimersByTimeAsync(0);
		expect(save).toHaveBeenCalledTimes(2);
		expect(save.mock.calls[1][1]).toEqual([{ questionId: "q", answersIds: { a: "second" } }]);
		expect(onStatus.mock.calls.map(([status]) => status)).toEqual(["saving", "saved"]);
		writer.dispose();
	});
	test.each(["online", "edit"])("retries a network failure on %s", async (trigger) => {
		const { save, onStatus, writer, change } = setup();
		save.mockRejectedValueOnce(new QuizRequestError("offline", new TypeError("network")));
		change("first");
		await jest.advanceTimersByTimeAsync(1000);
		expect(onStatus).toHaveBeenLastCalledWith("error");
		if (trigger === "online") writer.retry();
		else change("next");
		await jest.advanceTimersByTimeAsync(1000);
		expect(save).toHaveBeenCalledTimes(2);
		expect(onStatus).toHaveBeenLastCalledWith("saved");
		writer.dispose();
	});
	test("closed attempt requests reconciliation and stops further saves", async () => {
		const { save, onConflict, writer, change } = setup();
		save.mockRejectedValueOnce(new QuizRequestError("attempt-closed"));
		change("first");
		await jest.advanceTimersByTimeAsync(1000);
		expect(onConflict).toHaveBeenCalledTimes(1);
		change("next");
		await jest.advanceTimersByTimeAsync(1000);
		expect(save).toHaveBeenCalledTimes(1);
		writer.dispose();
	});
	test("disposing aborts the in-flight save, cancels debounce and ignores its late success", async () => {
		const { save, onStatus, writer, change } = setup();
		let finish: (value: QuizAttemptState) => void;
		save.mockImplementation(
			() =>
				new Promise((resolve) => {
					finish = resolve;
				}),
		);
		change("first");
		await jest.advanceTimersByTimeAsync(1000);
		change("second");
		writer.dispose();
		onStatus.mockClear();
		expect(save.mock.calls[0][2].aborted).toBe(true);
		finish(attempt);
		await jest.advanceTimersByTimeAsync(2000);
		expect(save).toHaveBeenCalledTimes(1);
		expect(onStatus).not.toHaveBeenCalled();
	});
	test("unknown failure reaches generic handling without being relabelled a save/network failure", async () => {
		const { save, onStatus, onUnexpectedError, writer, change } = setup();
		const error = new Error("invariant");
		save.mockRejectedValueOnce(error);
		change("first");
		await jest.advanceTimersByTimeAsync(1000);
		expect(onUnexpectedError).toHaveBeenCalledWith(error);
		expect(onStatus).not.toHaveBeenCalledWith("error");
		writer.dispose();
	});
});
