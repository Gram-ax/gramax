import CommandFailedError from "@ext/errorHandlers/client/components/CommandFailedError";
import ErrorCode from "@ext/errorHandlers/model/ErrorCode";
import t from "@ext/localization/locale/translate";
import { makeCause, makeError, withDialog } from "@sb/harness";
import type { Meta, StoryObj } from "@storybook/react-vite";

/** Chosen by `errorCode`; an error without one goes to `ErrorDialog / kind: failure` instead. */
const meta = {
	title: "core/extensions/errorHandlers/client/components/CommandFailedError",
	component: CommandFailedError,
	decorators: [withDialog],
	parameters: { layout: "fullscreen" },
} satisfies Meta<typeof CommandFailedError>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Shaped as `MainMiddleware.ts:32` builds it: the command name is prepended to the cause message. */
export const Default: Story = {
	args: {
		error: makeError({
			message: t("app.error.command-failed.body"),
			title: t("app.error.command-failed.title"),
			cause: makeCause("TypeError", "storage/init Cannot read properties of undefined (reading 'name')"),
			props: { showCause: true, version: "1.14.2", errorCode: ErrorCode.CommandFailed },
		}),
		onCancelClick: () => {},
	},
};

/** As in `FetchService.ts:69`: the response did not parse as JSON, so there is no cause. */
export const WithoutCause: Story = {
	args: {
		error: makeError({
			message: t("app.error.command-failed.body"),
			title: t("app.error.command-failed.title"),
			props: { errorCode: ErrorCode.CommandFailed },
		}),
		onCancelClick: () => {},
	},
};
