import {
	EnterpriseInvalidSourceDataDialog,
	InvalidSourceDataDialog,
} from "@ext/storage/logic/SourceDataProvider/components/InvalidSourceDataError";
import { withDialog } from "@sb/harness";
import type { Meta, StoryObj } from "@storybook/react-vite";

/** Presentational parts only: the wrapper pulls in `SourceDataService` and the restore modal. */
const meta = {
	title: "core/extensions/storage/logic/SourceDataProvider/InvalidSourceDataError",
	component: InvalidSourceDataDialog,
	decorators: [withDialog],
	parameters: { layout: "fullscreen" },
} satisfies Meta<typeof InvalidSourceDataDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

const noop = () => {};

export const Default: Story = {
	args: { canConnect: true, onCancel: noop, onConnect: noop },
};

export const NothingToReconnect: Story = {
	args: { canConnect: false, onCancel: noop, onConnect: noop },
};

export const Enterprise: Story = {
	args: { canConnect: false, onCancel: noop, onConnect: noop },
	render: ({ onCancel }) => <EnterpriseInvalidSourceDataDialog onCancel={onCancel} />,
};
