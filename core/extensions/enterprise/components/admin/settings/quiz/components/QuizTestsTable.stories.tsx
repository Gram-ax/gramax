import { AdminNavigationProvider } from "@ext/enterprise/components/admin/contexts/AdminNavigationContext";
import { SettingsContext, type SettingsContextType } from "@ext/enterprise/components/admin/contexts/SettingsContext";
import type { QuizTest } from "@ext/enterprise/components/admin/settings/quiz/types/QuizComponentTypes";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { QuizTestsTable } from "./QuizTestsTable";

const answer = (id: number, patch: Partial<QuizTest>): QuizTest => ({
	id,
	started_at: null,
	timed_out: false,
	test_id: 1,
	test_title: "Охрана труда",
	score: 12,
	successful: true,
	questions_count: 20,
	scored_count: 15,
	questions_hash: "a1",
	article_id: 1,
	test_mode: "test",
	user_mail: `user${id}@example.com`,
	test_version: "1",
	test_version_date: "2026-09-01T09:00:00Z",
	created_at: new Date("2026-10-20T10:00:00Z"),
	...patch,
});

const rows = [
	answer(1, { started_at: new Date("2026-10-20T09:58:00Z") }),
	answer(4, { timed_out: true, started_at: new Date("2026-10-20T09:55:00Z") }),
	answer(5, { timed_out: true, successful: false, score: 0, started_at: new Date("2026-10-20T09:55:00Z") }),
	answer(2, { score: 6, successful: false }),
	answer(3, { test_title: "Оценка курса", test_mode: "survey", successful: null, score: 0, scored_count: 0 }),
];

const directory = [
	{ email: "user1@example.com", name: "Анна Смирнова" },
	{ email: "user2@example.com", name: "Олег Петров" },
	{ email: "user3@example.com", name: "Мария Иванова" },
	{ email: "user4@example.com", name: "Константинопольский Александр Владимирович" },
];

const settings = {
	getQuizUsersAnswers: async () => ({ data: rows, has_more: false, next_cursor: null }),
	getQuizForms: async () => [],
	searchAnsweredUsers: async () => [],
	searchUsersByEmails: async (emails: string[]) =>
		directory.filter((user) => emails.some((mail) => mail.toLowerCase() === user.email.toLowerCase())),
	exportQuizResults: async () => new Blob(),
} as unknown as SettingsContextType;

const meta = {
	title: "core/extensions/enterprise/admin/settings/quiz/QuizTestsTable",
	component: QuizTestsTable,
	decorators: [
		(Story) => (
			<AdminNavigationProvider>
				<SettingsContext.Provider value={settings}>
					<div className="h-96">
						<Story />
					</div>
				</SettingsContext.Provider>
			</AdminNavigationProvider>
		),
	],
	parameters: { layout: "fullscreen" },
} satisfies Meta<typeof QuizTestsTable>;

export default meta;
type Story = StoryObj<typeof meta>;

export const PassedFailedAndSurvey: Story = { args: { isHealthy: true } };
