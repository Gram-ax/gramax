import { SearchButton } from "@components/Layouts/CatalogLayout/RightNavigation/SearchButton";
import { SearchToolbarGroup } from "@components/Layouts/CatalogLayout/RightNavigation/SearchToolbarGroup";
import type { Meta, StoryObj } from "@storybook/react";
import { IconButton } from "@ui-kit/Button";
import { GlassToolbar, GlassToolbarButton, GlassToolbarIcon } from "@ui-kit/GlassToolbar";
import { Icon } from "@ui-kit/Icon";
import { QuizQuestionRow, QuizQuestionsGroup } from "./QuizQuestionsGroup";
import { QuizTimerBadge } from "./QuizTimerBadge";
import { QuizTimerButton } from "./QuizTimerButton";

const meta: Meta<typeof QuizQuestionsGroup> = {
	title: "core/extensions/quiz/QuizQuestionsGroup",
	component: QuizQuestionsGroup,
	decorators: [
		(Story) => (
			<section aria-label="Навигация теста" className="w-60 py-4">
				<Story />
			</section>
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

export const Timed: Story = {
	args: {
		...Reader.args,
		timer: <QuizTimerBadge label="Осталось 12:34" time="12:34" warning={false} />,
	},
};

export const LastMinute: Story = {
	args: {
		...Reader.args,
		timer: <QuizTimerBadge label="Осталось 0:43" time="0:43" warning />,
	},
};

export const LongTitle: Story = {
	args: {
		...Timed.args,
		title: "Вопросы итогового тестирования по информационной безопасности",
	},
};

export const Collapsed: Story = {
	render: () => (
		<div className="flex items-center gap-2">
			<SearchToolbarGroup
				search={<SearchButton aria-label="Поиск" className="w-full justify-start" />}
				timer={<QuizTimerButton label="Осталось 12:34" onClick={noop} time="12:34" warning={false} />}
			/>
			<GlassToolbar>
				<GlassToolbarButton aria-label="Навигация по статье" focusable type="button">
					<GlassToolbarIcon icon="list" />
				</GlassToolbarButton>
			</GlassToolbar>
		</div>
	),
};

export const CollapsedLastMinute: Story = {
	render: () => (
		<div className="flex items-center gap-2">
			<SearchToolbarGroup
				search={<SearchButton aria-label="Поиск" className="w-full justify-start" />}
				timer={<QuizTimerButton label="Осталось 0:43" onClick={noop} time="0:43" warning />}
			/>
			<GlassToolbar>
				<GlassToolbarButton aria-label="Навигация по статье" focusable type="button">
					<GlassToolbarIcon icon="list" />
				</GlassToolbarButton>
			</GlassToolbar>
		</div>
	),
};
