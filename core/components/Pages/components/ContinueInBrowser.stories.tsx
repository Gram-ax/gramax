import ContinueInBrowser from "@components/Pages/components/ContinueInBrowser";
import type { Meta, StoryObj } from "@storybook/react-vite";

/** A full page, not a dialog: the web editor stops and waits for the answer. */
const meta = {
	title: "core/components/Pages/components/ContinueInBrowser",
	component: ContinueInBrowser,
	parameters: { layout: "fullscreen" },
	decorators: [
		(Story) => (
			<div className="h-screen">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof ContinueInBrowser>;

export default meta;

export const Default: StoryObj<typeof meta> = { args: { onContinue: () => {} } };
