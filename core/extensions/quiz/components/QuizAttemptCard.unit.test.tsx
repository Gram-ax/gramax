import type { CheckAnswer } from "@ext/markdown/elements/answer/types";
import { Question } from "@ext/markdown/elements/question/render/components/Question";
import { QuestionsContext } from "@ext/markdown/elements/question/render/logic/QuestionsProvider";
import { createQuestionsStore, type StoredQuestion } from "@ext/markdown/elements/question/render/logic/QuestionsStore";
import { createQuizAttemptSession, type QuizAttemptSession } from "@ext/quiz/attempts/attemptState";
import { QuizAttemptProvider } from "@ext/quiz/attempts/QuizAttemptProvider";
import { QuizRequestError } from "@ext/quiz/logic/QuizRequestError";
import { getQuizDraftKey, type QuizDraftScope } from "@ext/quiz/logic/quizDraft";
import type { QuizReaderState, QuizSettings } from "@ext/quiz/models/types";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { TooltipProvider } from "@ui-kit/Tooltip";
import { QuizNavigationInfo } from "./QuizNavigationInfo";

const mockSettings: { quiz: QuizSettings } = { quiz: { timeLimit: 2, canRetake: true, maxAttempts: 3 } };
let mockSession: QuizAttemptSession;
jest.mock("@ext/quiz/attempts/useQuizAttemptLifecycle", () => ({ useQuizAttemptLifecycle: () => mockSession }));
jest.mock("@ext/quiz/hooks/useQuizDraft", () => ({ useQuizDraft: () => ({}) }));
jest.mock("@core-ui/ContextServices/ArticleProps", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM marker
	__esModule: true,
	default: {
		get value() {
			return mockSettings;
		},
	},
}));
jest.mock("@core-ui/hooks/usePlatform", () => ({ usePlatform: () => ({ isDocportal: true }) }));
jest.mock("@ext/quiz/hooks/useIsQuizEnabled", () => ({ useIsQuizEnabled: () => true }));
jest.mock("@ext/quiz/hooks/useIsGuest", () => ({ useIsGuest: () => false }));
jest.mock("@ext/localization/locale/translate", () => ({
	pluralize: (count: number, forms: { many: string }) => `${count} ${forms.many}`,
	// biome-ignore lint/style/useNamingConvention: Jest ESM marker
	__esModule: true,
	default: (key: string, values?: Record<string, string | number>) =>
		values ? `${key} ${Object.values(values).join("/")}` : key,
	getCurrentLanguage: () => "en",
}));
beforeAll(() => {
	Element.prototype.scrollIntoView = jest.fn();
});
const question = (id: string, order: number): StoredQuestion => ({
	id,
	order,
	title: `Secret ${id}`,
	type: "one",
	answers: {},
	selectedAnswers: {},
});
const attempt = { attemptId: 7, remainingSeconds: 90, timeLimitSeconds: 120, draft: [], attemptsLeft: 2 };
const ready: QuizReaderState = { supportsAttempts: true, attempt: null, result: null, attemptsLeft: 3 };
const result = { passed: false, questions: [], selectedAnswers: [], timedOut: true, score: 0, attemptsLeft: 0 };
const setup = (
	reader = ready,
	settings: QuizSettings = { timeLimit: 2, canRetake: true, maxAttempts: 3 },
	identity: QuizDraftScope = { workspace: "/ws", catalog: "cat", path: "article.md", email: "reader@example.com" },
) => {
	mockSettings.quiz = settings;
	const questions = createQuestionsStore({
		first: { ...question("first", 0), showIf: ["missing"] },
		second: question("second", 1),
	});
	const transport = {
		load: jest.fn(async () => reader),
		start: jest.fn(async () => attempt),
		save: jest.fn(async () => attempt),
		submit: jest.fn(
			async (_answers: CheckAnswer[], _attemptId: number | undefined, _signal: AbortSignal) => result,
		),
	};
	mockSession = createQuizAttemptSession({
		questions,
		settings,
		transport,
		draft: { read: () => null, remove: jest.fn(), watch: () => () => {} },
		onUnexpectedError: (error) => {
			throw error;
		},
	});
	const tree = (
		<QuestionsContext.Provider value={questions}>
			<QuizAttemptProvider
				enabled={false}
				path="article.md"
				questions={questions}
				scope={getQuizDraftKey(identity)}
				settings={settings}
			>
				<p>Before article</p>
				<Question id="first" type="one">
					<p>Secret first</p>
					<button type="button">Hidden control</button>
				</Question>
				<p>Between questions</p>
				<Question id="second" type="one">
					<p>Secret second</p>
					<button type="button">Visible control</button>
				</Question>
				<p>After article</p>
				<QuizNavigationInfo />
			</QuizAttemptProvider>
		</QuestionsContext.Provider>
	);
	const view = render(<TooltipProvider>{tree}</TooltipProvider>);
	return { session: mockSession, questions, transport, view };
};
afterEach(() => {
	mockSession?.dispose();
	jest.useRealTimers();
	window.sessionStorage.clear();
});
beforeAll(() => {
	global.ResizeObserver = class {
		observe() {}
		disconnect() {}
	} as unknown as typeof ResizeObserver;
});

test.each(["test", "survey"] as const)(
	"ordinary %s exposes initial read failure and Retry restores input",
	async (mode) => {
		const { session, transport, questions } = setup({ ...ready, attemptsLeft: null }, { mode, canRetake: true });
		transport.load.mockRejectedValueOnce(new QuizRequestError("offline"));
		await act(() => session.load());
		expect(screen.getByText("editor.question.attempt-errors.offline")).toBeTruthy();
		expect(questions.getState().state.type).toBe("loading");
		await act(async () => fireEvent.click(screen.getByRole("button", { name: "quiz.footer.retry" })));
		expect(questions.getState().state.type).toBe("answering");
		expect(session.store.getState().phase).toBe("active");
		expect(transport.load).toHaveBeenCalledTimes(2);
	},
);

test("ordinary manual submit failure keeps its footer retry without showing the header card", async () => {
	const { session, transport } = setup({ ...ready, attemptsLeft: null }, { canRetake: true });
	await act(() => session.load());
	transport.submit.mockRejectedValueOnce(new QuizRequestError("offline"));
	await act(() => session.submit());
	expect(session.store.getState()).toMatchObject({ phase: "active", submitReason: "manual", errorCode: "offline" });
	expect(screen.queryByTestId("quiz-attempt-card")).toBeNull();
	expect(screen.queryByText("editor.question.attempt-errors.offline")).toBeNull();
});

test("initial loading and ready hide question bodies and navigation titles but keep article text and one card before hidden first question", async () => {
	const { session } = setup();
	expect(screen.queryByText("Secret second")).toBeNull();
	await act(() => session.load());
	expect(screen.getAllByTestId("quiz-attempt-card")).toHaveLength(1);
	expect(screen.queryByText(/^quiz\.attempt\.number/)).toBeNull();
	expect(screen.getByText("Between questions")).toBeTruthy();
	expect(screen.getByText("Before article")).toBeTruthy();
	expect(screen.getByText("After article")).toBeTruthy();
	expect(screen.queryByText("Secret second")).toBeNull();
	expect(screen.queryByRole("button", { name: "Visible control" })).toBeNull();
	const placeholders = document.querySelectorAll("[data-quiz-placeholder]");
	expect(placeholders).toHaveLength(2);
	expect(
		[...placeholders].every(
			(el) => el.getAttribute("aria-hidden") === "true" && !el.querySelector("button,input,a"),
		),
	).toBe(true);
});
test("Start activates once and transfers keyboard focus to the card", async () => {
	const { session, transport, questions } = setup();
	await act(() => session.load());
	await act(async () => fireEvent.click(screen.getByRole("button", { name: "quiz.attempt.start" })));
	expect(transport.start).toHaveBeenCalledTimes(1);
	expect(questions.getState().state.type).toBe("answering");
	expect(screen.getAllByText("Secret second")).toHaveLength(2);
	expect(document.activeElement).toBe(screen.getByTestId("quiz-attempt-card"));
	await act(() => session.load());
});
test("pinned attempt without source time limit resumes on load, including zero attempts left", async () => {
	const { session, transport } = setup(
		{ ...ready, attempt: { ...attempt, attemptsLeft: 0 }, attemptsLeft: 0 },
		{ canRetake: true },
	);
	expect(screen.queryByText("Secret second")).toBeNull();
	await act(() => session.load());
	expect(session.store.getState().phase).toBe("active");
	expect(transport.start).not.toHaveBeenCalled();
	expect(screen.getByRole("button", { name: "Visible control" })).toBeTruthy();
});
test.each(["unsupported", "offline"] as const)(
	"max-only restricted %s blocks bodies and labels without flash",
	async (failure) => {
		const { session, transport } = setup(ready, { canRetake: true, maxAttempts: 3 });
		expect(screen.queryByText("Secret second")).toBeNull();
		if (failure === "unsupported") transport.load.mockResolvedValue({ ...ready, supportsAttempts: false });
		else transport.load.mockRejectedValue(new QuizRequestError("offline"));
		await act(() => session.load());
		expect(screen.queryByText("Secret second")).toBeNull();
		expect(screen.queryByRole("button", { name: "Visible control" })).toBeNull();
		expect(screen.getByText(`editor.question.attempt-errors.${failure}`)).toBeTruthy();
	},
);
test("supported max-only stays an ordinary form", async () => {
	const { session, transport } = setup(ready, { canRetake: true, maxAttempts: 3 });
	await act(() => session.load());
	expect(screen.getByRole("button", { name: "Visible control" })).toBeTruthy();
	expect(screen.queryByRole("button", { name: "quiz.attempt.start" })).toBeNull();
	expect(transport.start).not.toHaveBeenCalled();
});
test("timeout empty result hides the header and shows zero score in the footer without Retake", async () => {
	const { session, questions, transport } = setup({ ...ready, result, attemptsLeft: 0 });
	await act(() => session.load());
	expect(screen.queryByRole("region", { name: "quiz.attempt.timed-out" })).toBeNull();
	expect(
		screen.getAllByText(/^quiz\.attempt\.outcome quiz\.attempt\.timed-out\/quiz\.attempt\.correct 0\//),
	).toHaveLength(1);
	expect(screen.queryByRole("button", { name: "quiz.footer.retake" })).toBeNull();
	expect(screen.getAllByText("Secret second")).toHaveLength(2);
	expect(questions.getState().state.type).toBe("finished");
	expect(transport.start).not.toHaveBeenCalled();
});
test("timed Retake shows ready; cancelling restores the result without starting", async () => {
	const { session, questions, transport } = setup({
		...ready,
		result: { ...result, attemptsLeft: 1 },
		attemptsLeft: 1,
	});
	await act(() => session.load());
	const retake = screen.getByRole("button", { name: "quiz.footer.retake" });
	fireEvent.click(retake);
	expect(session.store.getState().phase).toBe("ready");
	expect(screen.queryByText("Secret second")).toBeNull();
	fireEvent.click(screen.getByRole("button", { name: "quiz.footer.cancel-retake" }));
	expect(questions.getState().state.type).toBe("finished");
	expect(session.store.getState().phase).toBe("finished");
	expect(transport.start).not.toHaveBeenCalled();
});

test("timeout retry stays read-only and resubmits same attempt without required validation", async () => {
	jest.useFakeTimers();
	const { session, transport, questions } = setup({ ...ready, attempt });
	await act(() => session.load());
	transport.submit.mockRejectedValueOnce(new QuizRequestError("offline"));
	await act(async () => {
		await jest.advanceTimersByTimeAsync(90_000);
	});
	expect(session.store.getState().submitReason).toBe("timeout");
	expect(questions.getState().state.type).not.toBe("answering");
	expect(screen.queryByRole("button", { name: "quiz.footer.continue-editing" })).toBeNull();
	await act(async () => fireEvent.click(screen.getByRole("button", { name: "quiz.footer.retry" })));
	expect(transport.submit).toHaveBeenCalledTimes(2);
	expect(transport.submit.mock.calls.map((args) => args[1])).toEqual([7, 7]);
	expect(session.store.getState().phase).toBe("finished");
});

test("last-minute announcement is once per attempt across ticks and reader reload; the footer announces the result", async () => {
	jest.useFakeTimers();
	const { session, transport, view, questions } = setup({ ...ready, attempt });
	await act(() => session.load());
	await act(async () => {
		await jest.advanceTimersByTimeAsync(30_000);
	});
	const messages = () => screen.queryAllByRole("status").map((node) => node.textContent);
	expect(messages().filter((message) => message === "quiz.attempt.last-minute")).toHaveLength(1);
	await act(async () => {
		await jest.advanceTimersByTimeAsync(1000);
	});
	expect(messages().filter((message) => message === "quiz.attempt.last-minute")).toHaveLength(1);
	expect(screen.queryByRole("timer")).toBeNull();
	await act(() => session.submit("timeout"));
	expect(messages().filter((message) => message === "quiz.attempt.timed-out")).toHaveLength(0);
	expect(messages().filter((message) => message?.includes("quiz.attempt.timed-out"))).toHaveLength(1);
	view.unmount();
	session.dispose();
	const next = setup({ ...ready, attempt: { ...attempt, remainingSeconds: 50 } });
	await act(() => next.session.load());
	expect(screen.queryAllByRole("status").some((node) => node.textContent === "quiz.attempt.last-minute")).toBe(false);
	expect(questions.getState().state.type).toBe("finished");
	expect(transport.start).not.toHaveBeenCalled();
});

test("timeout label takes priority even when the saved result passed, keeping the server score", async () => {
	const { session } = setup({
		...ready,
		result: { ...result, passed: true, score: 8, attemptsLeft: 1 },
		attemptsLeft: 1,
	});
	await act(() => session.load());
	expect(screen.queryByRole("region", { name: "quiz.attempt.timed-out" })).toBeNull();
	expect(
		screen.getAllByText(/^quiz\.attempt\.outcome quiz\.attempt\.timed-out\/quiz\.attempt\.correct 8\//),
	).toHaveLength(1);
	expect(screen.queryByText(/quiz\.attempt\.correct 0\//)).toBeNull();
});

test("expired resume shows automatic sending rather than Continue while its result is pending", async () => {
	const { session, transport } = setup({ ...ready, attempt: { ...attempt, remainingSeconds: 0 } });
	transport.submit.mockImplementation(() => new Promise(() => {}));
	await act(() => session.load());
	expect(screen.getByRole("region", { name: "quiz.attempt.timed-out" }).textContent).toContain("quiz.footer.sending");
	expect(transport.submit).toHaveBeenCalledTimes(1);
});

test("a stored result is not announced when the page opens", async () => {
	const { session } = setup({ ...ready, result: { ...result, attemptsLeft: 1 }, attemptsLeft: 1 });
	await act(() => session.load());
	await waitFor(() => expect(screen.queryByTestId("quiz-attempt-card")).toBeNull());
	expect(screen.getAllByRole("status")[0].textContent).toBe("");
});

test.each([
	{ workspace: "/another-ws", catalog: "cat", path: "article.md", email: "reader@example.com" },
	{ workspace: "/ws", catalog: "cat", path: "article.md", email: "another-reader@example.com" },
	{ workspace: "/ws", catalog: "another-cat", path: "article.md", email: "reader@example.com" },
	{ workspace: "/ws", catalog: "cat", path: "another-article.md", email: "reader@example.com" },
])(
	"attempt 7 announces independently for reader scope %j and stays silent after same-scope reload",
	async (identity) => {
		const openAttempt = { ...ready, attempt: { ...attempt, remainingSeconds: 50 } };
		const first = setup(openAttempt);
		await act(() => first.session.load());
		expect(screen.getByText("quiz.attempt.last-minute")).toBeTruthy();
		first.view.unmount();
		first.session.dispose();
		const second = setup(openAttempt, { timeLimit: 2 }, identity);
		await act(() => second.session.load());
		expect(screen.getByText("quiz.attempt.last-minute")).toBeTruthy();
		second.view.unmount();
		second.session.dispose();
		const reload = setup(openAttempt, { timeLimit: 2 }, identity);
		await act(() => reload.session.load());
		expect(screen.queryByText("quiz.attempt.last-minute")).toBeNull();
	},
);
