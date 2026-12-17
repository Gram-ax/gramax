import type { Meta, StoryObj } from "@storybook/react-vite";
import { Button } from "@ui-kit/Button";
import { useState } from "react";
import HTMLPreview from "./HTMLPreview";

const meta = {
	title: "core/extensions/markdown/elements/html/HTMLPreview",
	component: HTMLPreview,
	args: {
		onOpenChange: () => undefined,
		open: true,
		closeLabel: "Close",
		content:
			"<style>body{font:18px system-ui;padding:32px}button{padding:12px 24px}</style><h1>Interactive HTML</h1><button onclick=\"this.textContent='Clicked'\">Click me</button>",
	},
	render: (args) => {
		const [open, setOpen] = useState(args.open);
		return (
			<>
				<Button onClick={() => setOpen(true)}>Open HTML</Button>
				<HTMLPreview {...args} onOpenChange={setOpen} open={open} />
			</>
		);
	},
} satisfies Meta<typeof HTMLPreview>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Interactive: Story = {};
export const Scrollable: Story = {
	args: {
		content:
			'<div style="height:200vh;background:linear-gradient(#dbeafe,#93c5fd);padding:32px"><h1>Scrollable HTML</h1></div>',
	},
};
