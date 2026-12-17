import { createQuestionsStore, type StoredQuestion } from "@ext/markdown/elements/question/render/logic/QuestionsStore";
import { toIsoDate } from "./isoDate";
import { readQuizDraft } from "./quizDraft";
import { bindQuizDraftWriter, DRAFT_WRITE_DELAY_MS } from "./quizDraftWriter";

jest.mock("@ui-kit/Toast", () => ({ toast: jest.fn() }));

const question: StoredQuestion = {
	id: "q1",
	order: 0,
	title: "q1",
	type: "one",
	answers: { a: { id: "a", title: "A", value: false }, b: { id: "b", title: "B", value: false } },
	selectedAnswers: {},
};

const result = {
	passed: true,
	questions: [{ questionId: "q1", isCorrect: true, correctAnswersIds: ["a"] }],
	selectedAnswers: [{ questionId: "q1", answersIds: { a: true } }],
};

const KEY = "draft";
const SIGNATURE = "sig";

const setup = () => {
	const store = createQuestionsStore({ q1: question });
	const dispose = bindQuizDraftWriter(store, KEY, SIGNATURE);
	return { store, dispose };
};

describe("quiz draft writer", () => {
	beforeEach(() => {
		window.localStorage.clear();
		jest.useFakeTimers();
	});
	afterEach(() => jest.useRealTimers());

	test("writes nothing while the store is loading", () => {
		const { store } = setup();
		store.getState().selectAnswer("q1", "a", true);
		jest.advanceTimersByTime(DRAFT_WRITE_DELAY_MS * 2);
		expect(readQuizDraft(KEY, SIGNATURE)).toBeNull();
	});

	test("writes answers once after the debounce delay", () => {
		const { store } = setup();
		store.getState().setState({ type: "answering" });
		store.getState().selectAnswer("q1", "a", true);
		store.getState().selectAnswer("q1", "b", true);
		jest.advanceTimersByTime(DRAFT_WRITE_DELAY_MS - 1);
		expect(readQuizDraft(KEY, SIGNATURE)).toBeNull();
		jest.advanceTimersByTime(1);
		expect(readQuizDraft(KEY, SIGNATURE)).toEqual({
			retake: false,
			previousResult: null,
			answers: { q1: { b: true } },
		});
	});

	test("a retake without any answer is kept as a retake draft", () => {
		const { store } = setup();
		store.getState().resetStore();
		jest.advanceTimersByTime(DRAFT_WRITE_DELAY_MS);
		expect(readQuizDraft(KEY, SIGNATURE)).toEqual({ retake: true, previousResult: null, answers: { q1: {} } });
	});

	test("a retake draft remembers the result it started from", () => {
		const { store } = setup();
		store.getState().restoreStoredAnswers(result);
		store.getState().setState({ type: "finished", passed: true });
		store.getState().resetStore();
		jest.advanceTimersByTime(DRAFT_WRITE_DELAY_MS);
		expect(readQuizDraft(KEY, SIGNATURE)?.previousResult).toBe(store.getState().fingerprintResult(result));
	});

	test("an untouched first attempt leaves no draft", () => {
		const { store } = setup();
		store.getState().setState({ type: "answering" });
		store.getState().selectAnswer("q1", "a", true);
		jest.advanceTimersByTime(DRAFT_WRITE_DELAY_MS);
		store.getState().selectAnswer("q1", "a", false);
		jest.advanceTimersByTime(DRAFT_WRITE_DELAY_MS);
		expect(readQuizDraft(KEY, SIGNATURE)).toBeNull();
	});

	test("a date question left on today's default leaves no draft", () => {
		const date: StoredQuestion = {
			...question,
			id: "d1",
			type: "date",
			answers: { d: { id: "d", value: false } },
		};
		const store = createQuestionsStore({ d1: date });
		bindQuizDraftWriter(store, KEY, SIGNATURE);
		store.getState().applyDateDefaults(toIsoDate(new Date()));
		store.getState().setState({ type: "answering" });
		store.getState().replaceSelectedAnswers("d1", { d: "2020-01-01" });
		jest.advanceTimersByTime(DRAFT_WRITE_DELAY_MS);
		expect(readQuizDraft(KEY, SIGNATURE)).not.toBeNull();
		store.getState().replaceSelectedAnswers("d1", { d: toIsoDate(new Date()) });
		jest.advanceTimersByTime(DRAFT_WRITE_DELAY_MS);
		expect(readQuizDraft(KEY, SIGNATURE)).toBeNull();
	});

	test("clears the draft right away when the attempt is submitted", () => {
		const { store } = setup();
		store.getState().resetStore();
		store.getState().selectAnswer("q1", "a", true);
		jest.advanceTimersByTime(DRAFT_WRITE_DELAY_MS);
		expect(readQuizDraft(KEY, SIGNATURE)).not.toBeNull();

		store.getState().selectAnswer("q1", "b", true);
		store.getState().setState({ type: "finished", passed: true });
		jest.advanceTimersByTime(DRAFT_WRITE_DELAY_MS * 2);
		expect(readQuizDraft(KEY, SIGNATURE)).toBeNull();
	});

	test("flushes a pending write on dispose", () => {
		const { store, dispose } = setup();
		store.getState().setState({ type: "answering" });
		store.getState().selectAnswer("q1", "a", true);
		dispose();
		expect(readQuizDraft(KEY, SIGNATURE)).toEqual({
			retake: false,
			previousResult: null,
			answers: { q1: { a: true } },
		});
	});
});
