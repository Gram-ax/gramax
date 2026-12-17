import PageDataContext from "@core-ui/ContextServices/PageDataContext";
import ErrorConfirmService from "@ext/errorHandlers/client/ErrorConfirmService";
import serializeError from "@ext/errorHandlers/logic/serializeError";
import ErrorCode from "@ext/errorHandlers/model/ErrorCode";
import {
	QuestionsContext,
	QuestionsProvider,
	type QuestionsStoreApi,
} from "@ext/markdown/elements/question/render/logic/QuestionsProvider";
import type { StoredQuestion } from "@ext/markdown/elements/question/render/logic/QuestionsStore";
import { useQuizSubmit } from "@ext/quiz/hooks/useQuizSubmit";
import { QuizRequestError } from "@ext/quiz/logic/QuizRequestError";
import { getQuestionsSignature, getQuizDraftKey, writeQuizDraft } from "@ext/quiz/logic/quizDraft";
import type { QuizSettings } from "@ext/quiz/models/types";
import { act, render } from "@testing-library/react";
import { useContext } from "react";
import type { QuizAttemptSession } from "./attemptState";
import { useQuizAttempt, useQuizAttemptClock, useQuizAttemptScope } from "./QuizAttemptProvider";

const mockFetch = jest.fn();
const mockSettings = { current: { timeLimit: 1 } as QuizSettings };
const mockWorkspace = { path: "/ws", enterprise: { gesUrl: "https://ges.example", modules: { quiz: true } } };
jest.mock("@app/resolveModule/frontend", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest module marker
	__esModule: true,
	default: () => mockFetch,
}));
jest.mock("@ext/errorHandlers/client/ErrorConfirmService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest module marker
	__esModule: true,
	default: { notify: jest.fn() },
}));
jest.mock("@core-ui/hooks/usePlatform", () => ({ usePlatform: () => ({ isDocportal: true }) }));
jest.mock("@core-ui/ContextServices/Workspace", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest module marker
	__esModule: true,
	default: { current: () => mockWorkspace },
}));
jest.mock("@core-ui/ContextServices/PageDataContext", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest module marker
	__esModule: true,
	default: { value: { user: { info: { mail: "first@example.com" } } } },
}));
jest.mock("@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider", () => ({
	useCatalogPropsStore: (selector: (state: unknown) => unknown) => selector({ data: { name: "cat" } }),
}));
jest.mock("@core-ui/stores/ArticlePropsStore/ArticlePropsStore.provider", () => ({
	useArticlePropsStore: (selector: (state: unknown) => unknown) => selector({ data: { quiz: mockSettings.current } }),
}));
jest.mock("@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider", () => {
	const { default: Url } = jest.requireActual("@core-ui/ApiServices/Types/Url");
	const api = {
		isAnsweredTest: () => Url.fromBasePath("/latest", ""),
		startQuizAttempt: () => Url.fromBasePath("/start", ""),
		saveQuizAttempt: () => Url.fromBasePath("/save", ""),
		getAnswers: () => Url.fromBasePath("/submit", ""),
	};
	const get = () => api;
	return { useApiUrlCreator: get, useGetApiUrlCreator: () => get };
});
const question: StoredQuestion = {
	id: "q",
	order: 0,
	title: "Question",
	type: "one",
	answers: { a: { id: "a", value: false }, b: { id: "b", value: false } },
	selectedAnswers: {},
};
const attempt = {
	attemptId: 7,
	remainingSeconds: 40,
	timeLimitSeconds: 60,
	draft: [{ questionId: "q", answersIds: { a: true } }],
	attemptsLeft: 2,
};
const ready = { supportsAttempts: true, attempt: null, result: null, attemptsLeft: 2 };
const response = (data: unknown) => ({ ok: true, status: 200, json: async () => data });
let session: QuizAttemptSession;
let questions: QuestionsStoreApi;
let submitManually: () => void;
let readerScope: string | null;
const Probe = () => {
	session = useQuizAttempt();
	readerScope = useQuizAttemptScope();
	submitManually = useQuizSubmit().submit;
	questions = useContext(QuestionsContext);
	return null;
};
const tree = (q = question) => (
	<QuestionsProvider path="same.md" questions={{ q }}>
		<Probe />
	</QuestionsProvider>
);
const open = async () => {
	let view: ReturnType<typeof render>;
	await act(async () => {
		view = render(tree());
	});
	return view;
};
describe("one article lifecycle owner", () => {
	beforeEach(() => {
		mockFetch.mockReset();
		window.localStorage.clear();
		PageDataContext.value.user.info.mail = "first@example.com";
		mockSettings.current = { timeLimit: 1 };
		jest.mocked(ErrorConfirmService.notify).mockClear();
	});
	test("loads once; restores after reload, resumes on load and saves server draft", async () => {
		jest.useFakeTimers();
		mockFetch.mockResolvedValue(response({ ...ready, attempt }));
		const first = await open();
		expect(session.store.getState().phase).toBe("active");
		expect(questions.getState().questions.q.selectedAnswers).toEqual({ a: true });
		expect(mockFetch).toHaveBeenCalledTimes(1);
		first.unmount();
		await open();
		expect(questions.getState().questions.q.selectedAnswers).toEqual({ a: true });
		mockFetch.mockResolvedValue(response(attempt));
		act(() => questions.getState().selectAnswer("q", "b", true));
		await act(async () => {
			await jest.advanceTimersByTimeAsync(1000);
		});
		expect(mockFetch.mock.calls.at(-1)[0].toString()).toContain("/save");
		expect(JSON.parse(mockFetch.mock.calls.at(-1)[1])).toEqual({
			attemptId: 7,
			answers: [{ questionId: "q", answersIds: { b: true } }],
		});
		expect(session.store.getState().draftStatus).toBe("saved");
		jest.useRealTimers();
	});
	test("switching user on the same path creates a clean store and ignores the old pending reader response", async () => {
		let finish: (value: unknown) => void;
		mockFetch.mockImplementationOnce(
			() =>
				new Promise((resolve) => {
					finish = resolve;
				}),
		);
		const view = await open();
		expect(readerScope).toBe(
			getQuizDraftKey({ workspace: "/ws", catalog: "cat", path: "same.md", email: "first@example.com" }),
		);
		const previous = questions;
		act(() => questions.getState().selectAnswer("q", "a", true));
		PageDataContext.value.user.info.mail = "second@example.com";
		mockFetch.mockResolvedValue(response(ready));
		await act(async () => {
			view.rerender(tree());
		});
		expect(questions).not.toBe(previous);
		expect(readerScope).toBe(
			getQuizDraftKey({ workspace: "/ws", catalog: "cat", path: "same.md", email: "second@example.com" }),
		);
		expect(questions.getState().questions.q.selectedAnswers).toEqual({});
		expect(session.store.getState().phase).toBe("ready");
		await act(async () => {
			finish(response({ ...ready, attempt }));
		});
		expect(questions.getState().questions.q.selectedAnswers).toEqual({});
		expect(session.store.getState().attempt).toBeNull();
	});
	test("changed question definitions on the same path reconcile a new version and discard old answers", async () => {
		mockFetch.mockResolvedValue(response({ ...ready, attempt }));
		const view = await open();
		const previous = questions;
		const previousScope = readerScope;
		mockFetch.mockResolvedValue(response(ready));
		await act(async () => {
			view.rerender(tree({ ...question, title: "Changed version" }));
		});
		expect(questions).not.toBe(previous);
		expect(readerScope).toBe(previousScope);
		expect(questions.getState().questions.q.title).toBe("Changed version");
		expect(questions.getState().questions.q.selectedAnswers).toEqual({});
		expect(session.store.getState().phase).toBe("ready");
	});
	test("serialized save conflict with cause reloads reader state, no stale clock or counter overwrite", async () => {
		jest.useFakeTimers();
		mockFetch.mockResolvedValueOnce(response({ ...ready, attempt, attemptsLeft: 1 }));
		await open();
		mockFetch.mockResolvedValueOnce(response({ ...attempt, attemptsLeft: 9, remainingSeconds: 60 }));
		act(() => questions.getState().selectAnswer("q", "b", true));
		await act(async () => {
			await jest.advanceTimersByTimeAsync(1000);
		});
		expect(session.store.getState().attemptsLeft).toBe(1);
		mockFetch
			.mockResolvedValueOnce({
				ok: false,
				status: 400,
				json: async () => serializeError(new QuizRequestError("attempt-closed", new Error("expired"))),
			})
			.mockResolvedValueOnce(response({ ...ready, attemptsLeft: 0 }));
		act(() => questions.getState().selectAnswer("q", "a", true));
		await act(async () => {
			await jest.advanceTimersByTimeAsync(1000);
		});
		expect(session.store.getState().phase).toBe("exhausted");
		expect(ErrorConfirmService.notify).not.toHaveBeenCalled();
		jest.useRealTimers();
	});
	test("unexpected failures use CommandFailed technical details", async () => {
		const error = new Error("internal invariant");
		mockFetch.mockRejectedValue(error);
		await open();
		expect(ErrorConfirmService.notify).toHaveBeenCalledWith(
			expect.objectContaining({
				cause: error,
				props: expect.objectContaining({ errorCode: ErrorCode.CommandFailed }),
			}),
		);
		expect(questions.getState().state.type).toBe("loading");
	});
});

describe("local draft identity isolation", () => {
	test("switching user on an untimed article never restores the previous user local draft", async () => {
		mockFetch.mockReset();
		mockFetch.mockResolvedValue(response(ready));
		mockSettings.current = {};
		PageDataContext.value.user.info.mail = "first@example.com";
		window.localStorage.clear();
		const key = getQuizDraftKey({ workspace: "/ws", catalog: "cat", path: "same.md", email: "first@example.com" });
		writeQuizDraft(key, getQuestionsSignature([question]), {
			retake: false,
			previousResult: null,
			answers: { q: { a: true } },
		});
		const view = await open();
		expect(questions.getState().questions.q.selectedAnswers).toEqual({ a: true });
		PageDataContext.value.user.info.mail = "second@example.com";
		await act(async () => {
			view.rerender(tree());
		});
		expect(questions.getState().questions.q.selectedAnswers).toEqual({});
		expect(questions.getState().state.type).toBe("answering");
	});
});

describe("pinned attempt after a source policy change", () => {
	test("a cleared source timer still resumes a timed attempt with no local draft writes", async () => {
		jest.useFakeTimers();
		window.localStorage.clear();
		mockFetch.mockReset();
		mockSettings.current = {};
		mockFetch.mockResolvedValue(response({ ...ready, attempt, attemptsLeft: 0 }));
		await open();
		expect(session.store.getState().phase).toBe("active");
		act(() => questions.getState().selectAnswer("q", "b", true));
		mockFetch.mockResolvedValue(response(attempt));
		await act(async () => {
			await jest.advanceTimersByTimeAsync(1000);
		});
		expect(session.store.getState().attempt.timeLimitSeconds).toBe(60);
		expect(session.store.getState().attemptsLeft).toBe(0);
		expect(Object.keys(window.localStorage).filter((key) => key.startsWith("gramax-quiz-draft:"))).toEqual([]);
		expect(mockFetch.mock.calls.at(-1)[0].toString()).toContain("/save");
		jest.useRealTimers();
	});
});

describe("wake revalidation in the article owner", () => {
	beforeEach(() => {
		jest.useFakeTimers();
		mockFetch.mockReset();
		mockSettings.current = { timeLimit: 1 };
	});
	afterEach(() => jest.useRealTimers());
	test.each(["test", "survey"] as const)(
		"ordinary %s recovers initial failed read online and preserves active edits on wake",
		async (mode) => {
			mockSettings.current = { mode, canRetake: true };
			window.localStorage.clear();
			mockFetch
				.mockRejectedValueOnce(new QuizRequestError("offline"))
				.mockResolvedValue(response({ ...ready, attemptsLeft: null }));
			const view = await open();
			expect(session.store.getState().phase).toBe("error");
			await act(async () => window.dispatchEvent(new Event("online")));
			expect(session.store.getState().phase).toBe("active");
			expect(questions.getState().state.type).toBe("answering");
			act(() => questions.getState().selectAnswer("q", "b", true));
			for (const event of ["focus", "pageshow", "online"])
				await act(async () => window.dispatchEvent(new Event(event)));
			expect(questions.getState().questions.q.selectedAnswers).toEqual({ b: true });
			expect(mockFetch).toHaveBeenCalledTimes(2);
			view.unmount();
		},
	);
	test.each(["focus", "pageshow", "online"])(
		"%s revalidates server time before unlocking the same active input",
		async (event) => {
			mockFetch.mockResolvedValueOnce(response({ ...ready, attempt }));
			const view = await open();
			act(() => {
				questions.getState().selectAnswer("q", "b", true);
			});
			let finish: (value: unknown) => void;
			mockFetch.mockImplementationOnce(
				() =>
					new Promise((resolve) => {
						finish = resolve;
					}),
			);
			act(() => window.dispatchEvent(new Event(event)));
			expect(questions.getState().state.type).toBe("paused");
			await act(async () => {
				finish(response({ ...ready, attempt: { ...attempt, remainingSeconds: 9 }, attemptsLeft: 0 }));
			});
			expect(questions.getState().state.type).toBe("answering");
			expect(questions.getState().questions.q.selectedAnswers).toEqual({ b: true });
			expect(session.clock.store.getState().remainingSeconds).toBe(9);
			expect(mockFetch.mock.calls.map((call) => call[0].toString().split("?")[0])).toEqual([
				"/latest",
				"/latest",
			]);
			view.unmount();
			act(() => window.dispatchEvent(new Event(event)));
			expect(mockFetch).toHaveBeenCalledTimes(2);
		},
	);
});

describe("clock subscribers and validation boundary", () => {
	beforeEach(() => {
		jest.useFakeTimers();
		mockFetch.mockReset();
		mockSettings.current = { timeLimit: 1 };
	});
	afterEach(() => jest.useRealTimers());
	test("two clock consumers share an anchor, and total duration does not rerender each second", async () => {
		let secondsRenders = 0;
		let totalRenders = 0;
		const Seconds = () => {
			secondsRenders++;
			return <span data-testid="seconds">{useQuizAttemptClock((clock) => clock.remainingSeconds)}</span>;
		};
		const Total = () => {
			totalRenders++;
			return <span>{useQuizAttemptClock((clock) => clock.totalSeconds)}</span>;
		};
		mockFetch.mockResolvedValue(response({ ...ready, attempt }));
		let view: ReturnType<typeof render>;
		await act(async () => {
			view = render(
				<QuestionsProvider path="same.md" questions={{ q: question }}>
					<Probe />
					<Seconds />
					<Total />
				</QuestionsProvider>,
			);
		});
		const beforeSeconds = secondsRenders;
		const beforeTotal = totalRenders;
		await act(async () => {
			await jest.advanceTimersByTimeAsync(5000);
		});
		expect(view.getByTestId("seconds").textContent).toBe("35");
		expect(secondsRenders).toBeGreaterThan(beforeSeconds);
		expect(totalRenders).toBe(beforeTotal);
		expect(mockFetch).toHaveBeenCalledTimes(1);
		view.unmount();
	});
	test("manual required and invalid checks block while timeout sends the incomplete latest answers without focusing", async () => {
		global.CSS = { escape: (value: string) => value } as typeof CSS;
		mockFetch.mockResolvedValueOnce(
			response({ ...ready, attempt: { ...attempt, remainingSeconds: 2, draft: [] } }),
		);
		let view: ReturnType<typeof render>;
		await act(async () => {
			view = render(tree({ ...question, isRequired: true }));
		});
		act(() => {
			questions.getState().setInputInvalid("q", true);
			submitManually();
		});
		expect(mockFetch).toHaveBeenCalledTimes(1);
		expect(questions.getState().focusState).toEqual({ questionId: "q", state: "error" });
		act(() => questions.getState().setFocusedQuestion("q", "default"));
		mockFetch.mockResolvedValue(
			response({ passed: false, questions: [], selectedAnswers: [], timedOut: true, attemptsLeft: 1 }),
		);
		await act(async () => {
			await jest.advanceTimersByTimeAsync(2000);
		});
		expect(mockFetch).toHaveBeenCalledTimes(2);
		expect(JSON.parse(mockFetch.mock.calls[1][1])).toEqual({
			attemptId: 7,
			answers: [{ questionId: "q", answersIds: {} }],
		});
		expect(questions.getState().focusState?.state).not.toBe("error");
		expect(session.store.getState().phase).toBe("finished");
		view.unmount();
	});
});
