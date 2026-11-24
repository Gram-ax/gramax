import CheckoutConflictErrorComponent from "@ext/git/actions/Branch/error/components/CheckoutConflictError";
import GitError from "@ext/git/core/GitCommands/errors/GitError";
import GitErrorCode from "@ext/git/core/GitCommands/errors/model/GitErrorCode";
import { makeLibGit2Cause, withDialog } from "@sb/harness";
import type { Meta, StoryObj } from "@storybook/react-vite";

const meta = {
	title: "core/extensions/git/actions/Branch/error/CheckoutConflictError",
	component: CheckoutConflictErrorComponent,
	decorators: [withDialog],
	parameters: { layout: "fullscreen" },
} satisfies Meta<typeof CheckoutConflictErrorComponent>;

export default meta;
type Story = StoryObj<typeof meta>;

// Built like `getGitError` (`GitCommands.ts:290`): libgit2 class/code `20/11` maps to `CheckoutConflictError`.
export const Default: Story = {
	args: {
		error: new GitError(
			GitErrorCode.CheckoutConflictError,
			makeLibGit2Cause({
				command: "git_checkout_tree",
				subset: 1,
				class: 20,
				code: 11,
				message: "1 conflict prevents checkout",
				args: { path: "/gramax-docs", ref: "refs/heads/feature/new-onboarding" },
			}),
			{ repositoryPath: "/gramax-docs" },
			"checkout",
		),
		onCancelClick: () => {},
	},
};
