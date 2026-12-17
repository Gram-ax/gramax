import GitError from "@ext/git/core/GitCommands/errors/GitError";
import GitErrorCode from "@ext/git/core/GitCommands/errors/model/GitErrorCode";
import NotFoundErrorHandler from "@ext/git/error/NotFoundErrorHandler";
import { makeLibGit2Cause, withDialog } from "@sb/harness";
import type { Meta, StoryObj } from "@storybook/react-vite";

const meta = {
	title: "core/extensions/git/error/NotFoundErrorHandler",
	component: NotFoundErrorHandler,
	decorators: [withDialog],
	parameters: { layout: "fullscreen" },
} satisfies Meta<typeof NotFoundErrorHandler>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Branch lookup by name found nothing. */
export const Branch: Story = {
	args: {
		error: new GitError(
			GitErrorCode.NotFoundError,
			makeLibGit2Cause({
				command: "branch_info",
				subset: 1,
				class: 4,
				code: 3,
				message: "cannot locate local branch 'jul-20261231231231'",
				args: { repoPath: "/gramax-docs", name: "jul-20261231231231" },
			}),
			{ repositoryPath: "/gramax-docs", what: "jul-20261231231231" },
			"branch",
		),
		onCancelClick: () => {},
	},
};

/** Raised by us without a libgit2 cause: details show the throw-site stack instead. */
export const BranchWithoutCause: Story = {
	args: {
		error: new GitError(
			GitErrorCode.NotFoundError,
			null,
			{ repositoryPath: "/gramax-docs", what: "jul-20261231231231" },
			"branch",
		),
		onCancelClick: () => {},
	},
};

/**
 * libgit2 found no remote whose fetch refspec matches the ref: `origin` exists but its refspec
 * is missing, so the catalog looks connected yet the branch cannot be resolved.
 */
export const RemoteNotDetermined: Story = {
	args: {
		error: new GitError(
			GitErrorCode.NotFoundError,
			makeLibGit2Cause({
				command: "push",
				subset: 1,
				class: 4,
				code: 1,
				message: "could not determine remote for 'refs/remotes/origin/test'; class=Reference (4)",
				// As the app prints them: `rustcall` has already passed args through `redactCreds`.
				args: {
					repoPath: "/gramax-docs",
					creds: {
						authorName: "<redacted>",
						authorEmail: "<redacted>",
						accessToken: "<redacted>",
						username: "git",
						protocol: "https",
					},
				},
			}),
			{
				repositoryPath: "/gramax-docs",
				remoteUrl: "https://gitlab.example.com/dr/gramax.git",
			},
			"push",
		),
		onCancelClick: () => {},
	},
};

/** Same code from a command without its own text: generic body, libgit2 line in details. */
export const Unknown: Story = {
	args: {
		error: new GitError(
			GitErrorCode.NotFoundError,
			makeLibGit2Cause({
				command: "git_commit_create",
				subset: 1,
				class: 4,
				code: 3,
				message: "object not found - no match for id (7c1f0a2e9d4b6c8a0f3e5d7b9a1c3e5f7d9b1a3c)",
				args: { path: "/gramax-docs" },
			}),
			{ repositoryPath: "/gramax-docs" },
			"commit",
		),
		onCancelClick: () => {},
	},
};

/** Checkout failure with a real libgit2 cause. */
export const Checkout: Story = {
	args: {
		error: new GitError(
			GitErrorCode.NotFoundError,
			makeLibGit2Cause({
				command: "git_revparse_single",
				subset: 1,
				class: 4,
				code: 3,
				message: "reference 'refs/heads/feature/new-onboarding' not found",
				args: { path: "/gramax-docs", ref: "feature/new-onboarding" },
			}),
			{ repositoryPath: "/gramax-docs" },
			"checkout",
		),
		onCancelClick: () => {},
	},
};
