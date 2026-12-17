import { AdminHeaderProvider } from "@ext/enterprise/components/admin/contexts/AdminHeaderContext";
import {
	AdminNavigationProvider,
	useAdminNavigation,
} from "@ext/enterprise/components/admin/contexts/AdminNavigationContext";
import { SettingsContext, type SettingsContextType } from "@ext/enterprise/components/admin/contexts/SettingsContext";
import { AdminHeaderOutlet } from "@ext/enterprise/components/admin/modal/AdminHeaderOutlet";
import type {
	QuizFormSummary,
	QuizTest,
} from "@ext/enterprise/components/admin/settings/quiz/types/QuizComponentTypes";
import { Page } from "@ext/enterprise/types/Page";
import { getQuizFixture } from "@sb/quizAnalyticsFixtures";
import { quizFormSummariesFixture } from "@sb/quizFormSummaries";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { type ReactNode, useLayoutEffect, useState } from "react";
import { expect, userEvent, within } from "storybook/test";
import QuizComponent from "./QuizComponent";

const answers: QuizTest[] = [
	{
		id: 1,
		started_at: null,
		timed_out: false,
		test_id: 1,
		test_title: "Информационная безопасность",
		score: 12,
		successful: true,
		questions_count: 16,
		scored_count: 15,
		questions_hash: "a1",
		article_id: 1,
		test_mode: "test",
		user_mail: "ivanov@example.com",
		test_version: "1",
		test_version_date: "2026-09-01T09:00:00Z",
		created_at: new Date("2026-10-20T10:00:00Z"),
	},
];

const makeSettings = (
	getQuizForms: () => Promise<QuizFormSummary[]>,
	getQuizFormAnswers: SettingsContextType["getQuizFormAnswers"] = async () => {
		throw new Error("not stubbed");
	},
) =>
	({
		settings: { quiz: { enabled: true } },
		gesUrl: "https://ges.example.com",
		update: async () => {},
		ensureLoaded: async () => {},
		isInitialLoading: () => false,
		isRefreshing: () => false,
		getTabError: () => undefined,
		healthcheckDataProvider: async () => true,
		getQuizForms,
		getQuizFormAnswers,
		getQuizUsersAnswers: async () => ({ data: answers, has_more: false, next_cursor: null }),
		searchAnsweredUsers: async () => [],
		exportQuizResults: async () => new Blob(),
	}) as unknown as SettingsContextType;

const forms = quizFormSummariesFixture();

const readySettings = makeSettings(async () => forms);
const surveySettings = makeSettings(
	async () => forms,
	async () => getQuizFixture("portal-feedback").dto,
);
const emptySettings = makeSettings(async () => []);
const pendingSettings = makeSettings(() => new Promise(() => {}));
const failedSettings = makeSettings(async () => {
	throw new Error("GES is down");
});

const OpenQuizPage = ({ tests, children }: { tests?: string[]; children: ReactNode }) => {
	const { navigate } = useAdminNavigation();
	const [ready, setReady] = useState(false);
	useLayoutEffect(() => {
		navigate(Page.QUIZ, tests ? { tests } : undefined);
		setReady(true);
	}, [navigate, tests]);
	return ready ? children : null;
};

const withQuizPage = (settings: SettingsContextType, tests?: string[]) => (Story: () => ReactNode) => (
	<AdminHeaderProvider>
		<AdminNavigationProvider>
			<SettingsContext.Provider value={settings}>
				<OpenQuizPage tests={tests}>
					<div className="flex h-screen flex-col gap-4 p-6">
						<AdminHeaderOutlet />
						<div className="min-h-0 flex-1">
							<Story />
						</div>
					</div>
				</OpenQuizPage>
			</SettingsContext.Provider>
		</AdminNavigationProvider>
	</AdminHeaderProvider>
);

const meta = {
	title: "core/extensions/enterprise/admin/settings/quiz/QuizComponent",
	component: QuizComponent,
	parameters: { layout: "fullscreen" },
} satisfies Meta<typeof QuizComponent>;

export default meta;
type Story = StoryObj<typeof meta>;

export const FormsList: Story = { decorators: [withQuizPage(readySettings)] };

export const VersionsExpanded: Story = {
	decorators: [withQuizPage(readySettings)],
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(await canvas.findByRole("button", { name: /^(Развернуть версии|Expand versions)$/ }));
		await expect(await canvas.findAllByText(/^(текущая|current)$/)).not.toHaveLength(0);
	},
};

export const FromMailLink: Story = { decorators: [withQuizPage(readySettings, ["Информационная безопасность"])] };

export const Loading: Story = { decorators: [withQuizPage(pendingSettings)] };

export const Empty: Story = { decorators: [withQuizPage(emptySettings)] };

export const LoadFailed: Story = { decorators: [withQuizPage(failedSettings)] };

export const SurveyDashboardOpened: Story = {
	decorators: [withQuizPage(surveySettings)],
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(await canvas.findByText(getQuizFixture("portal-feedback").title));
		await expect(
			await canvas.findByRole("button", { name: /^(Назад к списку|Back to the list)$/ }),
		).toBeInTheDocument();
		await expect(
			await canvas.findAllByText(/^(Ответили|Answered) \d+/, undefined, { timeout: 5000 }),
		).not.toHaveLength(0);
	},
};
