import ErrorDetails from "@ext/errorHandlers/client/components/ErrorDetails";
import t from "@ext/localization/locale/translate";
import { makeCause } from "@sb/harness";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { InlineError } from "@ui-kit/InlineError";

/** An error that stays in place instead of opening a dialog; the counterpart of `ErrorDialog`. */
const meta = {
	title: "core/ui-kit/components/InlineError",
	component: InlineError,
	parameters: { layout: "padded" },
} satisfies Meta<typeof InlineError>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A diagram in an article failed to render (`DiagramError`, `AlertError`). */
export const Default: Story = {
	args: {
		title: t("diagram.error.render-failed"),
		children: t("diagram.error.cannot-get-data"),
	},
};

/** An enterprise admin tab failed to load (`TabErrorBlock`). */
export const WithAction: Story = {
	args: {
		title: t("error"),
		children: "Request failed with status code 502",
		action: { text: t("try-again"), onClick: () => {} },
	},
};

/**
 * A crash with a stack to report. `details` places itself in the text column:
 * a wrapping grid row inside the primitive would leave a gap even with no details.
 */
export const WithDetails: Story = {
	args: {
		title: t("app.error.something-went-wrong"),
		children: t("app.error.command-failed.body"),
		details: (
			<ErrorDetails
				cause={makeCause("TypeError", "Cannot read properties of undefined (reading 'id')")}
				className="col-start-2 my-0"
			/>
		),
	},
};

/** An LFS file not yet fetched is a state, not a breakage; `status` is explicit since the default is `error`. */
export const Info: Story = {
	args: {
		title: t("alert.image.unavailable"),
		children: t("git.lfs.file-is-pointer"),
		icon: "cloud-alert",
		status: "info",
	},
};
