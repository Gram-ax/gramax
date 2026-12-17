import type { Meta, StoryObj } from "@storybook/react-vite";
import { userEvent, within } from "storybook/test";
import { ReportUser } from "./ReportUser";

const meta = {
	title: "core/extensions/enterprise/admin/settings/feedback/ReportUser",
	component: ReportUser,
	parameters: { layout: "centered" },
} satisfies Meta<typeof ReportUser>;

export default meta;
type Story = StoryObj<typeof meta>;

export const WithFullName: Story = {
	args: {
		name: "Анна Смирнова",
		mail: "anna.smirnova@bank.ru",
	},
	decorators: [
		(Story) => (
			<div className="w-48 p-8">
				<Story />
			</div>
		),
	],
	play: async ({ canvasElement }) => {
		const target = await within(canvasElement).findByText("Анна Смирнова");
		await userEvent.hover(target);
		await within(canvasElement.ownerDocument.body).findByRole("tooltip");
	},
};

export const LongClippedName: Story = {
	args: {
		name: "Константинопольский Александр Владимирович",
		mail: "a.konstantinopolsky@bank.ru",
	},
	decorators: [
		(Story) => (
			<div className="w-44 p-8">
				<Story />
			</div>
		),
	],
	play: async ({ canvasElement }) => {
		const target = await within(canvasElement).findByText("Константинопольский Александр Владимирович");
		await userEvent.hover(target);
		await within(canvasElement.ownerDocument.body).findByRole("tooltip");
	},
};

export const EmailOnlyFallback: Story = {
	args: {
		name: "",
		mail: "reader@bank.ru",
	},
	decorators: [
		(Story) => (
			<div className="w-48 p-4">
				<Story />
			</div>
		),
	],
};

export const TableColumnPreview: Story = {
	args: {
		name: "Мария Иванова",
		mail: "maria.ivanova@bank.ru",
	},
	render: () => (
		<div className="w-full max-w-sm rounded-lg border border-secondary-border bg-secondary-bg p-4">
			<div className="grid grid-cols-2 gap-3 text-sm">
				<span className="text-xs font-medium text-muted">Пользователь</span>
				<span className="text-xs font-medium text-muted">Раздел</span>
				<ReportUser mail="anna.smirnova@bank.ru" name="Анна Смирнова" />
				<span className="text-muted">Оценки</span>
				<ReportUser mail="a.konstantinopolsky@bank.ru" name="Константинопольский Александр Владимирович" />
				<span className="text-muted">Комментарии</span>
				<ReportUser mail="external.reader@bank.ru" name="" />
				<span className="text-muted">Обучение</span>
			</div>
		</div>
	),
};
