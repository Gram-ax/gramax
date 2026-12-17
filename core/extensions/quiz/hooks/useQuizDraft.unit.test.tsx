import {
	QuestionsContext,
	QuestionsProvider,
	type QuestionsStoreApi,
} from "@ext/markdown/elements/question/render/logic/QuestionsProvider";
import type { StoredQuestion } from "@ext/markdown/elements/question/render/logic/QuestionsStore";
import {
	getQuestionsSignature,
	getQuizDraftKey,
	getResultFingerprint,
	writeQuizDraft,
} from "@ext/quiz/logic/quizDraft";
import { act, cleanup, render } from "@testing-library/react";
import { useContext } from "react";

const mockResult = { current: null as unknown };

jest.mock("@app/resolveModule/frontend", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: () => async () => ({
		ok: true,
		status: 200,
		json: async () => ({ supportsAttempts: true, result: mockResult.current, attempt: null, attemptsLeft: null }),
	}),
}));
jest.mock("@ext/errorHandlers/client/ErrorConfirmService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: { notify: jest.fn() },
}));
jest.mock("@ui-kit/Toast", () => ({ toast: jest.fn() }));
jest.mock("@core-ui/hooks/usePlatform", () => ({ usePlatform: () => ({ isDocportal: true }) }));
jest.mock("@core-ui/ContextServices/Workspace", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: {
		current: () => ({ path: "/ws", enterprise: { gesUrl: "https://ges.example", modules: { quiz: true } } }),
	},
}));
jest.mock("@core-ui/ContextServices/PageDataContext", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: { value: { user: { info: { mail: "reader@test.com" } } } },
}));
jest.mock("@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider", () => ({
	useCatalogPropsStore: (selector: (state: unknown) => unknown) => selector({ data: { name: "cat" } }),
}));
jest.mock("@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider", () => {
	const { default: Url } = jest.requireActual("@core-ui/ApiServices/Types/Url");
	const apiUrlCreator = {
		isAnsweredTest: () => Url.fromBasePath("/api/enterprise/quiz/getTestResult", "", { catalogName: "cat" }),
	};
	const getCreator = () => apiUrlCreator;
	return { useApiUrlCreator: getCreator, useGetApiUrlCreator: () => getCreator };
});

const PATH = "docs/test.md";

const question: StoredQuestion = {
	id: "q1",
	order: 0,
	title: "q1",
	type: "one",
	answers: { a: { id: "a", title: "A", value: false }, b: { id: "b", title: "B", value: false } },
	selectedAnswers: {},
};

const stored = {
	passed: true,
	questions: [{ questionId: "q1", isCorrect: true, correctAnswersIds: ["a"] }],
	selectedAnswers: [{ questionId: "q1", answersIds: { a: true } }],
};

const sameResult = getResultFingerprint(
	Object.fromEntries(stored.selectedAnswers.map((a) => [a.questionId, a.answersIds])),
	undefined,
);
const key = getQuizDraftKey({ workspace: "/ws", catalog: "cat", path: PATH, email: "reader@test.com" });
const signature = (q: StoredQuestion = question) => getQuestionsSignature([q]);

let probe: QuestionsStoreApi;
const Probe = () => {
	probe = useContext(QuestionsContext);
	return null;
};

const open = async (q: StoredQuestion = question) => {
	await act(async () => {
		render(
			<QuestionsProvider path={PATH} questions={{ q1: q }}>
				<Probe />
			</QuestionsProvider>,
		);
	});
	return probe.getState();
};

describe("an unfinished quiz attempt after a reload", () => {
	beforeEach(() => {
		window.localStorage.clear();
		mockResult.current = null;
	});

	test("restores the answers of a first attempt", async () => {
		writeQuizDraft(key, signature(), { retake: false, previousResult: null, answers: { q1: { b: true } } });

		const state = await open();
		expect(state.state).toMatchObject({ type: "answering", retaking: false });
		expect(state.questions.q1.selectedAnswers).toEqual({ b: true });
	});

	test("shows the in-progress retake instead of the stored result", async () => {
		mockResult.current = stored;
		writeQuizDraft(key, signature(), { retake: true, previousResult: sameResult, answers: { q1: { b: true } } });

		const state = await open();
		expect(state.state).toMatchObject({ type: "answering", retaking: true });
		expect(state.questions.q1.selectedAnswers).toEqual({ b: true });
		expect(state.previousResult?.state.type).toBe("finished");
	});

	test("shows the stored result and drops a plain draft once the quiz is already answered", async () => {
		mockResult.current = stored;
		writeQuizDraft(key, signature(), { retake: false, previousResult: null, answers: { q1: { b: true } } });

		const state = await open();
		expect(state.state.type).toBe("finished");
		expect(window.localStorage.getItem(key)).toBeNull();
	});

	test("cancelling a retake leaves no draft, and a reload shows the stored result", async () => {
		mockResult.current = stored;
		writeQuizDraft(key, signature(), { retake: true, previousResult: sameResult, answers: { q1: { b: true } } });

		const state = await open();
		expect(state.state).toMatchObject({ type: "answering", retaking: true });
		act(() => probe.getState().cancelRetake());
		expect(probe.getState().state.type).toBe("finished");
		expect(window.localStorage.getItem(key)).toBeNull();

		cleanup();
		const reloaded = await open();
		expect(reloaded.state.type).toBe("finished");
		expect(window.localStorage.getItem(key)).toBeNull();
	});

	test("drops a retake draft once a newer result was saved elsewhere", async () => {
		mockResult.current = stored;
		const older = getResultFingerprint({ q1: { b: true } }, undefined);
		writeQuizDraft(key, signature(), { retake: true, previousResult: older, answers: { q1: { b: true } } });

		const state = await open();
		expect(state.state).toMatchObject({ type: "finished", passed: true });
		expect(state.questions.q1.selectedAnswers).toEqual({ a: true });
		expect(state.previousResult).toBeNull();
		expect(window.localStorage.getItem(key)).toBeNull();
	});

	test("drops a retake draft left behind by a submit that finished before the reload", async () => {
		mockResult.current = stored;
		const older = getResultFingerprint({ q1: { b: true } }, undefined);
		writeQuizDraft(key, signature(), { retake: true, previousResult: older, answers: { q1: { a: true } } });

		const state = await open();
		expect(state.state.type).toBe("finished");
		expect(window.localStorage.getItem(key)).toBeNull();
	});

	test("drops a retake draft that has no origin when a result exists", async () => {
		mockResult.current = stored;
		writeQuizDraft(key, signature(), { retake: true, previousResult: null, answers: { q1: { b: true } } });

		const state = await open();
		expect(state.state.type).toBe("finished");
	});

	test("drops a draft of a quiz that has changed", async () => {
		writeQuizDraft(key, signature(), { retake: true, previousResult: sameResult, answers: { q1: { b: true } } });
		const changed = { ...question, type: "many" } as StoredQuestion;

		const state = await open(changed);
		expect(state.state).toMatchObject({ type: "answering" });
		expect(state.questions.q1.selectedAnswers).toEqual({});
		expect(window.localStorage.getItem(key)).toBeNull();
	});
});
