import type { Meta, StoryObj } from "@storybook/react";
import { QuizAttemptPlaceholder } from "./QuizAttemptPlaceholder";

const meta: Meta<typeof QuizAttemptPlaceholder> = {
	title: "core/extensions/quiz/QuizAttemptPlaceholder",
	component: QuizAttemptPlaceholder,
	args: { number: 1, questionId: "first" },
	decorators: [
		(Story) => (
			<div className="mx-auto w-full max-w-2xl p-4">
				<Story />
			</div>
		),
	],
};
export default meta;
type Story = StoryObj<typeof QuizAttemptPlaceholder>;
export const Locked: Story = {};
