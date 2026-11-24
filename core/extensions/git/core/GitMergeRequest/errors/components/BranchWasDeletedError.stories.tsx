import BranchWasDeletedErrorComponent from "@ext/git/core/GitMergeRequest/errors/components/BranchWasDeletedError";
import { MergeRequestErrorCode } from "@ext/git/core/GitMergeRequest/errors/types";
import { makeError, withDialog } from "@sb/harness";
import type { Meta, StoryObj } from "@storybook/react-vite";

/** The only `notice` in the registry: the switch already happened, the dialog just reports it. */
const meta = {
	title: "core/extensions/git/core/GitMergeRequest/errors/BranchWasDeletedError",
	component: BranchWasDeletedErrorComponent,
	decorators: [withDialog],
	parameters: { layout: "fullscreen" },
} satisfies Meta<typeof BranchWasDeletedErrorComponent>;

export default meta;
type Story = StoryObj<typeof meta>;

// As thrown by `MergeRequestCommands`: a code only, no message or cause.
export const Default: Story = {
	args: {
		error: makeError({ message: null, props: { errorCode: MergeRequestErrorCode.BranchWasDeleted } }),
		onCancelClick: () => {},
	},
};
