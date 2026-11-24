import type { Meta, StoryObj } from "@storybook/react";
import { IconButton } from "@ui-kit/Button";
import { Icon } from "@ui-kit/Icon";
import { QuizQuestionRow, QuizQuestionsGroup } from "./QuizQuestionsGroup";

const meta: Meta<typeof QuizQuestionsGroup> = {
	title: "core/extensions/quiz/QuizQuestionsGroup",
	component: QuizQuestionsGroup,
	decorators: [
		(Story) => (
			<div className="w-64 py-4">
				<Story />
			</div>
		),
	],
};

export default meta;
type Story = StoryObj<typeof QuizQuestionsGroup>;

const noop = () => undefined;

export const Editor: Story = {
	args: {
		title: "Вопросы",
		counter: "3",
		counterTooltip: "Всего",
		action: (
			<IconButton
				aria-label="Настройки тестирования и опросов"
				className="mr-1 shrink-0 opacity-70 transition-opacity hover:opacity-100 motion-reduce:transition-none"
				icon="settings"
				iconClassName="size-4"
				size="sm"
				variant="ghost"
			/>
		),
		children: (
			<>
				<QuizQuestionRow onSelect={noop} required title="Как часто менять пароль?" />
				<QuizQuestionRow
					onSelect={noop}
					required={false}
					title="Кому сообщать об инциденте информационной безопасности в нерабочее время?"
				/>
				<QuizQuestionRow onSelect={noop} required={false} title="Вопрос 3" />
			</>
		),
	},
};

export const Reader: Story = {
	args: {
		title: "Вопросы",
		counter: "1/2",
		counterTooltip: "Отвечено/Всего",
		children: (
			<>
				<QuizQuestionRow active onSelect={noop} required title="Как часто менять пароль?" />
				<QuizQuestionRow onSelect={noop} required={false} title="Кому сообщать об инциденте?" />
			</>
		),
	},
};

export const Finished: Story = {
	args: {
		title: "Вопросы",
		counter: "2/2",
		counterTooltip: "Отвечено/Всего",
		children: (
			<>
				<QuizQuestionRow
					onSelect={noop}
					required
					result={<Icon className="ml-auto shrink-0 text-status-success" icon="check" />}
					title="Как часто менять пароль?"
				/>
				<QuizQuestionRow
					onSelect={noop}
					required={false}
					result={<Icon className="ml-auto shrink-0 text-status-error" icon="x" />}
					title="Кому сообщать об инциденте?"
				/>
			</>
		),
	},
};
