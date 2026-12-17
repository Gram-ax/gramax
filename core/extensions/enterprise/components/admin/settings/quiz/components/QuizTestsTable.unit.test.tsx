// biome-ignore-all lint/style/useNamingConvention: Jest ESM mock markers
import { AdminNavigationProvider } from "@ext/enterprise/components/admin/contexts/AdminNavigationContext";
import { SettingsContext, type SettingsContextType } from "@ext/enterprise/components/admin/contexts/SettingsContext";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { TooltipProvider } from "@ui-kit/Tooltip";
import { MAX_PAGES_PER_LOAD } from "./loadVisibleRows";
import { QuizTestsTable } from "./QuizTestsTable";

jest.mock("@ext/localization/locale/translate", () => ({
	__esModule: true,
	default: (key: string) => key,
	getCurrentLanguage: () => "en",
}));

const originalIntersectionObserver = global.IntersectionObserver;

beforeAll(() => {
	global.IntersectionObserver = jest.fn(() => ({
		observe: jest.fn(),
		unobserve: jest.fn(),
		disconnect: jest.fn(),
	})) as unknown as typeof IntersectionObserver;
});

afterAll(() => {
	global.IntersectionObserver = originalIntersectionObserver;
});

const row = (id: number) => ({ id, user_mail: `u${id}@x.y`, test_mode: "test", created_at: new Date(2026, 9, 1) });

describe("QuizTestsTable scoped by extraFilter", () => {
	it("offers to load more when a capped call found nothing, and fetches the next batch on click", async () => {
		let page = 0;
		const getQuizUsersAnswers = jest.fn(async () => {
			page += 1;
			return { data: [row(page)], has_more: true, next_cursor: { id: String(page), created_at: "2026-10-01" } };
		});
		const settings = {
			getQuizUsersAnswers,
			getQuizForms: async () => [],
			searchAnsweredUsers: async () => [],
			searchUsersByEmails: async () => [],
		};

		render(
			<AdminNavigationProvider>
				<SettingsContext.Provider value={settings as unknown as SettingsContextType}>
					<TooltipProvider>
						<QuizTestsTable extraFilter={() => false} fixedFilters={{ articleId: 1 }} isHealthy />
					</TooltipProvider>
				</SettingsContext.Provider>
			</AdminNavigationProvider>,
		);

		const button = await screen.findByRole("button", { name: "enterprise.admin.quiz.attempts.load-more" });
		expect(getQuizUsersAnswers).toHaveBeenCalledTimes(MAX_PAGES_PER_LOAD);
		expect(screen.getByText("enterprise.admin.quiz.attempts.not-found")).toBeTruthy();

		fireEvent.click(button);
		await waitFor(() => expect(getQuizUsersAnswers).toHaveBeenCalledTimes(MAX_PAGES_PER_LOAD * 2));
	});
});

it("includes timeouts in the initial filter and the duration column", async () => {
	const getQuizUsersAnswers = jest.fn(async (..._args: [unknown, number, { result: string[] }]) => ({
		data: [
			{
				...row(1),
				test_title: "Timed",
				successful: true,
				score: 1,
				scored_count: 1,
				started_at: new Date(2026, 9, 1, 0, 0, -90),
				timed_out: true,
			},
		],
		has_more: false,
		next_cursor: null,
	}));
	const settings = {
		getQuizUsersAnswers,
		getQuizForms: async () => [],
		searchAnsweredUsers: async () => [],
		searchUsersByEmails: async () => [],
	};
	render(
		<AdminNavigationProvider>
			<SettingsContext.Provider value={settings as unknown as SettingsContextType}>
				<TooltipProvider>
					<QuizTestsTable fixedFilters={{ articleId: 1 }} isHealthy />
				</TooltipProvider>
			</SettingsContext.Provider>
		</AdminNavigationProvider>,
	);
	await waitFor(() => expect(getQuizUsersAnswers).toHaveBeenCalled());
	expect(screen.getByText("enterprise.admin.quiz.duration")).toBeTruthy();
	expect(getQuizUsersAnswers.mock.calls[0]?.[2]?.result).toEqual(["passed", "failed", "none", "timed_out"]);
});

it("shows its header with the loading row and asks for no answers until the page stops loading", async () => {
	const getQuizUsersAnswers = jest.fn(async () => ({ data: [], has_more: false, next_cursor: null }));
	const settings = {
		getQuizUsersAnswers,
		getQuizForms: async () => [],
		searchAnsweredUsers: async () => [],
		searchUsersByEmails: async () => [],
	};
	const answers = (isLoading: boolean) => (
		<AdminNavigationProvider>
			<SettingsContext.Provider value={settings as unknown as SettingsContextType}>
				<TooltipProvider>
					<QuizTestsTable isHealthy isLoading={isLoading} />
				</TooltipProvider>
			</SettingsContext.Provider>
		</AdminNavigationProvider>
	);
	const view = render(answers(true));
	expect(screen.getByText("enterprise.admin.quiz.users-test-table.created-at")).toBeTruthy();
	expect(screen.getByText("loading")).toBeTruthy();
	expect(getQuizUsersAnswers).not.toHaveBeenCalled();

	view.rerender(answers(false));
	await waitFor(() => expect(getQuizUsersAnswers).toHaveBeenCalledTimes(1));
});
