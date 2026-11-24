import NotFoundedBranchError from "@ext/git/actions/Clone/error/components/NotFoundedBranchError";
import { withDialog } from "@sb/harness";
import type { Meta, StoryObj } from "@storybook/react-vite";

const meta = {
	title: "core/extensions/git/actions/Clone/error/NotFoundedBranchError",
	component: NotFoundedBranchError,
	decorators: [withDialog],
	parameters: { layout: "fullscreen" },
} satisfies Meta<typeof NotFoundedBranchError>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
	args: { notFoundedBranch: "release/2026.7", onCancelClick: () => {} },
};
