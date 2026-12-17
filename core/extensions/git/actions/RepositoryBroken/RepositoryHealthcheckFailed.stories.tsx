import {
	RepositoryHealthcheckDialog,
	RepositoryHealthcheckError,
} from "@ext/git/actions/RepositoryBroken/RepositoryHealthcheckFailed";
import GitError from "@ext/git/core/GitCommands/errors/GitError";
import GitErrorCode from "@ext/git/core/GitCommands/errors/model/GitErrorCode";
import t from "@ext/localization/locale/translate";
import { makeLibGit2Cause, withDialog } from "@sb/harness";
import type { Meta, StoryObj } from "@storybook/react-vite";

const meta = {
	title: "core/extensions/git/actions/RepositoryBroken/RepositoryHealthcheckFailed",
	component: RepositoryHealthcheckDialog,
	decorators: [withDialog],
	parameters: { layout: "fullscreen" },
} satisfies Meta<typeof RepositoryHealthcheckDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

const noop = () => {};

const base = {
	// `HealthcheckFailed` (10/14): a stale `.git/index.lock` left by an interrupted operation.
	cause: makeLibGit2Cause({
		command: "git_add",
		subset: 1,
		class: 10,
		code: 14,
		message: "failed to lock file '.git/index.lock' for writing",
		args: { path: "/gramax-docs", patterns: ["docs/onboarding.md"] },
	}),
	escapeHatch: {
		// Web variant; desktop opens the folder instead (`useEscapeHatchAction`).
		text: t("git.error.broken.healthcheck.download-zip"),
		onClick: noop,
		startIcon: "download" as const,
		variant: "outline" as const,
	},
	onIgnore: noop,
	onRecover: noop,
};

export const Default: Story = { args: base };

/** Recovery in progress: buttons disabled, no close button. */
export const Recovering: Story = {
	args: {
		...base,
		inProgress: true,
		progress: {
			type: "download",
			percentage: 42,
			data: { id: 1, bytes: 4_194_304, downloadSpeedBytes: 1_048_576 },
		},
	},
};

/** The recovery attempt itself failed. */
export const RecoverFailed: Story = {
	args: { ...base, recoverError: new Error("failed to resolve address for gitlab.example.com") },
};

/** Same dialog opened through `ErrorModal` from the error registry instead of the status bar. */
export const FromErrorRegistry: StoryObj<typeof RepositoryHealthcheckError> = {
	render: (args) => <RepositoryHealthcheckError {...args} />,
	args: {
		error: new GitError(GitErrorCode.HealthcheckFailed, base.cause, { repositoryPath: "/gramax-docs" }),
		onCancelClick: noop,
	},
};
