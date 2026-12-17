import type { Meta, StoryObj } from "@storybook/react-vite";
import { PersonLabel } from "./PersonLabel";

const meta = {
	title: "core/ui-kit/PersonLabel",
	component: PersonLabel,
	parameters: { layout: "centered" },
} satisfies Meta<typeof PersonLabel>;

export default meta;
type Story = StoryObj<typeof meta>;

export const DropdownList: Story = {
	args: {
		name: "Анна Сергеева",
		mail: "demo-history-author-0@demo.test",
	},
	render: () => (
		<div className="flex w-80 max-w-full flex-col gap-1 rounded-lg border border-secondary-border bg-secondary-bg p-2">
			<div className="flex items-center px-2 py-1.5 text-sm">
				<PersonLabel mail="demo-history-author-0@demo.test" name="Анна Сергеева" />
			</div>
			<div className="flex items-center px-2 py-1.5 text-sm">
				<PersonLabel mail="demo-history-author-1@demo.test" name="Михаил Лебедев" />
			</div>
			<div className="flex items-center px-2 py-1.5 text-sm">
				<PersonLabel mail="konstantinopolskiy@company.ru" name="Константинопольский Александр Владимирович" />
			</div>
			<div className="flex items-center px-2 py-1.5 text-sm">
				<PersonLabel mail="editor@test.com" name="Editor" />
			</div>
			<div className="flex items-center px-2 py-1.5 text-sm">
				<PersonLabel mail="demo-history-team-11@demo.test" name="" />
			</div>
		</div>
	),
};
