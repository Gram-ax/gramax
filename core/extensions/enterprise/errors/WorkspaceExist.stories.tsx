import { EnterpriseErrorCode } from "@ext/enterprise/errors/getEnterpriseErrors";
import WorkspaceExist from "@ext/enterprise/errors/WorkspaceExist";
import t from "@ext/localization/locale/translate";
import { makeError, withDialog } from "@sb/harness";
import type { Meta, StoryObj } from "@storybook/react-vite";

const meta = {
	title: "core/extensions/enterprise/errors/WorkspaceExist",
	component: WorkspaceExist,
	decorators: [withDialog],
	parameters: { layout: "fullscreen" },
} satisfies Meta<typeof WorkspaceExist>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Built as `app/commands/enterprise/addWorkspace.ts` builds it; the path ends in the GES workspace id. */
export const Default: Story = {
	args: {
		error: makeError({
			message: t("enterprise.workspace-exists"),
			title: t("enterprise.workspace-exists-title"),
			isWarning: true,
			props: {
				errorCode: EnterpriseErrorCode.WorkspaceExist,
				workspacePath: "/Users/user/Gramax/9f3c1b2e-7a41-4d5e-9c88-1b0e2f6a4d31",
			},
		}),
		onCancelClick: () => {},
	},
};
