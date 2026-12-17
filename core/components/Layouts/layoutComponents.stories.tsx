import Links from "@components/Layouts/layoutComponents";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";

const meta = {
	title: "core/components/Layouts/layoutComponents",
	component: Links,
	parameters: { layout: "centered" },
	decorators: [
		(Story) => (
			<div className="w-64">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof Links>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The readers' comments row under the table of contents opens the floating panel of the discussion. */
export const ReadersComments: Story = {
	args: {
		articleLinks: [
			{ icon: "mail", title: "Замечание к статье", url: "mailto:docs@example.com" },
			{ icon: "comment", title: "Комментарии читателей · 5", onClick: fn() },
		],
	},
};
