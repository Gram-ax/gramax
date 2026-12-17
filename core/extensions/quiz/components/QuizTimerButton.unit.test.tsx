import { useCatalogViewportWidthStore } from "@components/Layouts/CatalogLayout/RightNavigation/catalogViewportWidthStore";
import { SearchToolbar } from "@components/Layouts/CatalogLayout/RightNavigation/SearchToolbar";
import ArticleRefService from "@core-ui/ContextServices/ArticleRef";
import { useSidebarsPinStore } from "@core-ui/ContextServices/Sidebars/SidebarsPinStore";
import { QuestionsContext } from "@ext/markdown/elements/question/render/logic/QuestionsProvider";
import { createQuestionsStore } from "@ext/markdown/elements/question/render/logic/QuestionsStore";
import { createQuizAttemptSession, type QuizAttemptSession } from "@ext/quiz/attempts/attemptState";
import { QuizAttemptProvider } from "@ext/quiz/attempts/QuizAttemptProvider";
import { QUIZ_ATTEMPT_CARD_ID } from "@ext/quiz/logic/quizReaderTargets";
import type { QuizSettings } from "@ext/quiz/models/types";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { TooltipProvider } from "@ui-kit/Tooltip";
import { QuizNavigationInfo } from "./QuizNavigationInfo";

let mockSession: QuizAttemptSession;
let mockReducedMotion = false;
let mockQuizEnabled = true;
const mockSettings: { quiz: QuizSettings } = { quiz: { timeLimit: 2 } };
jest.mock("@ext/quiz/attempts/useQuizAttemptLifecycle", () => ({ useQuizAttemptLifecycle: () => mockSession }));
jest.mock("@ext/quiz/hooks/useIsGuest", () => ({ useIsGuest: () => false }));
jest.mock("@ext/quiz/hooks/useQuizDraft", () => ({ useQuizDraft: () => ({}) }));
jest.mock("@core-ui/stores/ItemLinksStore/ItemLinksStore.provider", () => ({ useItemLinks: () => [] }));
jest.mock("@ext/serach/components/Search", () => ({ Search: ({ trigger }: { trigger: React.ReactNode }) => trigger }));
jest.mock("@ext/quiz/hooks/useIsQuizEnabled", () => ({ useIsQuizEnabled: () => mockQuizEnabled }));
jest.mock("motion/react", () => ({ ...jest.requireActual("motion/react"), useReducedMotion: () => mockReducedMotion }));
jest.mock("@core-ui/ContextServices/ArticleProps", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM marker
	__esModule: true,
	default: {
		get value() {
			return mockSettings;
		},
	},
}));
jest.mock("@ext/localization/locale/translate", () => ({
	pluralize: (count: number, forms: { many: string }) => `${count} ${forms.many}`,
	// biome-ignore lint/style/useNamingConvention: Jest ESM marker
	__esModule: true,
	default: (key: string, values?: Record<string, string | number>) =>
		values ? `${key} ${Object.values(values).join("/")}` : key,
	getCurrentLanguage: () => "en",
}));

const attempt = { attemptId: 7, remainingSeconds: 90, timeLimitSeconds: 120, draft: [], attemptsLeft: 2 };
const setup = (timed = true) => {
	mockSettings.quiz = timed ? { timeLimit: 2 } : {};
	const questions = createQuestionsStore({
		q: { id: "q", title: "Question one", type: "one", order: 0, answers: {}, selectedAnswers: {} },
	});
	const transport = {
		load: jest.fn(async () => ({
			supportsAttempts: true,
			attempt: timed ? attempt : null,
			result: null,
			attemptsLeft: 2,
		})),
		start: jest.fn(async () => attempt),
		save: jest.fn(async () => attempt),
		submit: jest.fn(),
	};
	mockSession = createQuizAttemptSession({
		questions,
		settings: mockSettings.quiz,
		transport,
		draft: { read: () => null, remove: jest.fn(), watch: () => () => {} },
		onUnexpectedError: (error) => {
			throw error;
		},
	});
	const article = document.createElement("div");
	article.dataset.testArticle = "";
	const card = document.createElement("div");
	card.id = QUIZ_ATTEMPT_CARD_ID;
	article.append(card);
	document.body.append(article);
	const view = render(
		<ArticleRefService.Provider value={article}>
			<QuestionsContext.Provider value={questions}>
				<QuizAttemptProvider
					enabled={false}
					path="article.md"
					questions={questions}
					scope={null}
					settings={mockSettings.quiz}
				>
					<TooltipProvider>
						<SearchToolbar />
						<QuizNavigationInfo />
					</TooltipProvider>
				</QuizAttemptProvider>
			</QuestionsContext.Provider>
		</ArticleRefService.Provider>,
	);
	return { ...view, article, card, questions, transport, session: mockSession };
};

beforeAll(() => {
	global.ResizeObserver = class {
		observe() {}
		disconnect() {}
	} as unknown as typeof ResizeObserver;
});
beforeEach(() => {
	jest.useFakeTimers();
	mockReducedMotion = false;
	mockQuizEnabled = true;
	useSidebarsPinStore.setState({ isLeftPinned: true });
	useCatalogViewportWidthStore.getState().setWidth(1200);
});
afterEach(() => {
	mockSession?.dispose();
	document.getElementById(QUIZ_ATTEMPT_CARD_ID)?.remove();
	document.querySelectorAll("[data-test-article]").forEach((element) => element.remove());
	jest.useRealTimers();
});

test("collapsed timer is first beside search; expansion removes it from keyboard navigation without restarting the attempt or clock", async () => {
	const interval = jest.spyOn(global, "setInterval");
	const { session, transport } = setup();
	await act(() => session.load());
	expect(screen.queryByRole("button", { name: /quiz.attempt.remaining-time/ })).toBeNull();
	expect(screen.getByText("1:30")).toBeTruthy();
	act(() => useCatalogViewportWidthStore.getState().setWidth(800));
	const timer = screen.getByRole("button", { name: "quiz.attempt.remaining-time 1:30" });
	const toolbarButtons = timer.parentElement?.querySelectorAll("button");
	expect(toolbarButtons?.[0]).toBe(timer);
	expect(toolbarButtons?.[1].getAttribute("data-testid")).toBe("catalog-search-trigger");
	act(() => jest.advanceTimersByTime(1000));
	expect(screen.getAllByText("1:29")).toHaveLength(2);
	act(() => useCatalogViewportWidthStore.getState().setWidth(1200));
	expect(screen.queryByRole("button", { name: /quiz.attempt.remaining-time/ })).toBeNull();
	expect(interval).toHaveBeenCalledTimes(1);
	interval.mockRestore();
	expect(transport.start).not.toHaveBeenCalled();
	expect(transport.load).toHaveBeenCalledTimes(1);
	expect(document.querySelectorAll('[aria-live="polite"]')).toHaveLength(0);
});

test("unpinning the left sidebar keeps the compact timer on wide screens and hides it again when pinned while preserving the same attempt", async () => {
	const { session, transport } = setup();
	await act(() => session.load());
	act(() => useSidebarsPinStore.setState({ isLeftPinned: false }));
	expect(screen.getByRole("button", { name: "quiz.attempt.remaining-time 1:30" })).toBeTruthy();
	act(() => useCatalogViewportWidthStore.getState().setWidth(1920));
	expect(screen.getByRole("button", { name: "quiz.attempt.remaining-time 1:30" })).toBeTruthy();
	act(() => jest.advanceTimersByTime(1000));
	expect(screen.getByRole("button", { name: "quiz.attempt.remaining-time 1:29" })).toBeTruthy();
	act(() => useSidebarsPinStore.setState({ isLeftPinned: true }));
	expect(screen.queryByRole("button", { name: /quiz.attempt.remaining-time/ })).toBeNull();
	expect(screen.getByText("1:29")).toBeTruthy();
	expect(transport.start).not.toHaveBeenCalled();
	expect(transport.load).toHaveBeenCalledTimes(1);
});

test("last minute colors both timer surfaces while preserving the question counter", async () => {
	const { session } = setup();
	await act(() => session.load());
	act(() => {
		useCatalogViewportWidthStore.getState().setWidth(800);
		jest.advanceTimersByTime(30000);
	});
	const timer = screen.getByRole("button", { name: "quiz.attempt.remaining-time 1:00" });
	expect(timer.className).toContain("text-status-warning");
	const badge = screen.getAllByText("1:00").find((element) => !timer.contains(element));
	expect(badge?.parentElement?.className).toContain("text-status-warning");
	expect(screen.getByText("0/1")).toBeTruthy();
});

test.each([false, true])(
	"timer scrolls only the known article container with reduced motion %s",
	async (reducedMotion) => {
		mockReducedMotion = reducedMotion;
		const { session, article, card } = setup();
		await act(() => session.load());
		act(() => useCatalogViewportWidthStore.getState().setWidth(800));
		const order: string[] = [];
		article.getBoundingClientRect = () => {
			order.push("container read");
			return { top: 50 } as DOMRect;
		};
		card.getBoundingClientRect = () => {
			order.push("card read");
			return { top: 300 } as DOMRect;
		};
		article.scrollTop = 100;
		article.scrollTo = jest.fn(() => {
			order.push("scroll write");
		});
		card.scrollIntoView = jest.fn();
		fireEvent.click(screen.getByRole("button", { name: "quiz.attempt.remaining-time 1:30" }));
		expect(article.scrollTo).toHaveBeenCalledWith({ top: 334, behavior: reducedMotion ? "auto" : "smooth" });
		expect(order.slice(-1)).toEqual(["scroll write"]);
		expect(order).toHaveLength(3);
		expect(card.scrollIntoView).not.toHaveBeenCalled();
	},
);

test("missing article containment uses the card scroll fallback", async () => {
	const { session, card } = setup();
	await act(() => session.load());
	act(() => useCatalogViewportWidthStore.getState().setWidth(800));
	document.body.append(card);
	card.scrollIntoView = jest.fn();
	fireEvent.click(screen.getByRole("button", { name: "quiz.attempt.remaining-time 1:30" }));
	expect(card.scrollIntoView).toHaveBeenCalledWith({ behavior: "smooth", block: "start" });
	card.remove();
});

test("ordinary forms retain the single search and old counter without a timer or progress", async () => {
	const { session } = setup(false);
	await act(() => session.load());
	act(() => useCatalogViewportWidthStore.getState().setWidth(800));
	expect(screen.queryByRole("button", { name: /quiz.attempt.remaining-time/ })).toBeNull();
	expect(screen.getByTestId("catalog-search-trigger").parentElement?.className).toContain("p-0");
	expect(screen.getByText("0/1")).toBeTruthy();
	expect(document.querySelector('[role="progressbar"]')).toBeNull();
});

test("non quiz pages render search without reading an attempt provider", () => {
	mockQuizEnabled = false;
	render(
		<TooltipProvider>
			<SearchToolbar />
		</TooltipProvider>,
	);
	expect(screen.getByTestId("catalog-search-trigger")).toBeTruthy();
});
