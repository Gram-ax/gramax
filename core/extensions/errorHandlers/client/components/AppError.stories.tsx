import AppError from "@ext/errorHandlers/client/components/AppError";
import BootError from "@ext/errorHandlers/logic/BootError";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import ErrorCode from "@ext/errorHandlers/model/ErrorCode";
import type { Meta, StoryObj } from "@storybook/react-vite";

const meta = {
	title: "core/extensions/errorHandlers/client/components/AppError",
	component: AppError,
	parameters: { layout: "fullscreen" },
	decorators: [
		(Story) => (
			<div className="h-screen">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof AppError>;

export default meta;
type Story = StoryObj<typeof meta>;

// Args as `wasm.ts` throws them: no message, no cause, only the code.
/** Browser lacks the required features. */
export const BrowserNotSupported: Story = {
	args: { error: new DefaultError(undefined, undefined, { errorCode: "wasmNotSupported" }) },
};

/** Page served without HTTPS or cross-origin isolation. */
export const NotHttps: Story = {
	args: { error: new DefaultError(undefined, undefined, { errorCode: "notHttps" }) },
};

/** The web app did not start: a `BootError` goes to `BootErrorPage`, whose stories cover every reason. */
export const BootFailure: Story = {
	args: {
		error: new BootError({
			reason: "network",
			stage: "download",
			durations: { download: 8420 },
			downloaded: 612_000,
			downloadTotal: 8_402_808,
			error: { name: "TypeError", message: "Load failed" },
			output: [],
			attempt: 2,
			userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 16_7 like Mac OS X)",
			hardwareConcurrency: 6,
		}),
	},
};

/** Unknown code: generic title, the error's own message as the body. */
export const Generic: Story = {
	args: { error: new DefaultError("Failed to fetch page data: 502") },
};

/** A failure the app did not recognise, as `MainMiddleware` wraps it: words in the body, the raw error under the details. */
export const UnrecognisedFailure: Story = {
	args: {
		error: new DefaultError(
			null,
			new Error(
				'PermissionDenied: Отказано в доступе. (os error 5);\nargs: { "path": "plugins/SearchMetricsPlugin/manifest.json" }',
			),
			{ errorCode: ErrorCode.CommandFailed },
		),
	},
};
