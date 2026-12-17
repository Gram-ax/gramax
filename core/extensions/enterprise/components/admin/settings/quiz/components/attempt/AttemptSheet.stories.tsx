import { SettingsContext, type SettingsContextType } from "@ext/enterprise/components/admin/contexts/SettingsContext";
import type { Meta, StoryObj } from "@storybook/react-vite";
import type { QuizAttemptData } from "../../types/QuizComponentTypes";
import { AttemptSheet } from "./AttemptSheet";

const startedAt = new Date("2026-11-01T10:00:00Z");
const data: QuizAttemptData = {
	createdAt: new Date("2026-11-01T10:05:00Z"),
	startedAt,
	timedOut: true,
	successful: true,
	score: 1,
	questions: [
		{
			id: "q",
			title: "Кому сообщить о подозрительном письме?",
			type: "one",
			answers: [
				{ id: "a", title: "Службе информационной безопасности", correct: true },
				{ id: "b", title: "Никому", correct: false },
			],
		},
	],
	answers: [{ questionId: "q", answersIds: { a: true } }],
};
const settings = {
	getQuizDetailedUserAnswers: async (id: number) =>
		id === 1 ? data : { ...data, createdAt: new Date("2026-11-01T10:02:00Z"), timedOut: false },
} as SettingsContextType;
const attempt = { id: 1, userMail: "learner@example.com", title: "Информационная безопасность", isSurvey: false };
const meta: Meta<typeof AttemptSheet> = {
	title: "core/extensions/enterprise/admin/settings/quiz/attempt/AttemptSheet",
	component: AttemptSheet,
	decorators: [
		(Story) => (
			<SettingsContext.Provider value={settings}>
				<Story />
			</SettingsContext.Provider>
		),
	],
	args: { attempt, onClose: () => {} },
};
export default meta;
type Story = StoryObj<typeof meta>;
export const TimedOut: Story = {};
export const SwitchAttempts: Story = {
	args: {
		attempt: {
			...attempt,
			attempts: [1, 2].map((id) => ({
				id,
				no: id,
				of: 2,
				createdAt: data.createdAt,
				startedAt,
				timedOut: id === 1,
				versionNumber: 1,
			})),
		},
	},
};
