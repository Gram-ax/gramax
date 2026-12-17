import { AdminHeaderProvider } from "@ext/enterprise/components/admin/contexts/AdminHeaderContext";
import { AdminHeaderOutlet } from "@ext/enterprise/components/admin/modal/AdminHeaderOutlet";
import { allQuestionTypesForm } from "@sb/quizAllTypesFixture";
import { getQuizFixture, type QuizFixtureId } from "@sb/quizAnalyticsFixtures";
import { WithQuizAttempts } from "@sb/quizAttempts";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, within } from "storybook/test";
import { toFormData } from "../../analytics/formData";
import type { FormData } from "../../analytics/types";
import { useDashboardScope } from "../useDashboardScope";
import { SurveyDashboard } from "./SurveyDashboard";

const fromFixture = (id: QuizFixtureId) => {
	const fixture = getQuizFixture(id);
	return { data: toFormData(fixture.articleId, fixture.dto), title: fixture.title, fixture: id };
};

interface HarnessProps {
	fixture: QuizFixtureId;
	data: FormData;
	title: string;
	isLoading?: boolean;
	version?: string | null;
}

const Harness = ({ fixture, data, title, isLoading = false, version = null }: HarnessProps) => {
	const scope = useDashboardScope(version);
	return (
		<WithQuizAttempts fixture={fixture}>
			<SurveyDashboard
				data={data}
				hasError={false}
				isLoading={isLoading}
				onBack={() => {}}
				onRetry={() => {}}
				scope={scope}
				title={title}
			/>
		</WithQuizAttempts>
	);
};

const allTypesData = (count: number): FormData => ({
	...allQuestionTypesForm(count),
	articleId: getQuizFixture("portal-feedback").articleId,
});

const meta = {
	title: "core/extensions/enterprise/admin/settings/quiz/dashboard/survey/SurveyDashboard",
	component: Harness,
	parameters: { layout: "fullscreen" },
	decorators: [
		(Story) => (
			<AdminHeaderProvider>
				<div className="flex h-screen flex-col gap-4 p-6">
					<AdminHeaderOutlet />
					<div className="min-h-0 flex-1">
						<Story />
					</div>
				</div>
			</AdminHeaderProvider>
		),
	],
} satisfies Meta<typeof Harness>;

export default meta;
type Story = StoryObj<typeof meta>;

export const PortalFeedback: Story = { args: fromFixture("portal-feedback") };

export const DocDayRegistration: Story = { args: fromFixture("docday-registration") };

export const TrainingFeedback: Story = { args: fromFixture("training-feedback") };

export const AllQuestionTypes: Story = {
	args: { fixture: "portal-feedback", data: allTypesData(120), title: "Все типы вопросов" },
};

export const FewAnswers: Story = {
	args: { fixture: "portal-feedback", data: allTypesData(3), title: "Все типы вопросов" },
};

export const EmptyPeriod: Story = {
	args: { ...fromFixture("portal-feedback"), data: { ...fromFixture("portal-feedback").data, answers: [] } },
};

export const Refreshing: Story = { args: { ...fromFixture("portal-feedback"), isLoading: true } };

export const OptionClickFiltersTheDashboard: Story = {
	args: fromFixture("portal-feedback"),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const optionTitle = getQuizFixture("portal-feedback").dto.versions[0].questions[1].answers[5].title;
		const [bar] = await canvas.findAllByRole("button", { name: new RegExp(optionTitle) });
		await expect(bar).toHaveAttribute("aria-pressed", "false");
		await userEvent.click(bar);
		await expect(bar).toHaveAttribute("aria-pressed", "true");
		await expect(await canvas.findByText(/^(из|of) \d+$/)).toBeInTheDocument();
	},
};
