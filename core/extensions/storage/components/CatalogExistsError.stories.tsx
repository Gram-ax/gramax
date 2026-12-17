import CatalogExistsError from "@ext/storage/components/CatalogExistsError";
import CatalogExistsErrorModel from "@ext/storage/models/CatalogExistsError";
import { withDialog } from "@sb/harness";
import type { Meta, StoryObj } from "@storybook/react-vite";

const meta = {
	title: "core/extensions/storage/components/CatalogExistsError",
	component: CatalogExistsError,
	decorators: [withDialog],
	parameters: { layout: "fullscreen" },
} satisfies Meta<typeof CatalogExistsError>;

export default meta;
type Story = StoryObj<typeof meta>;

// The real error class with the args of its only throw site (`GitSourceApi`): storage is `host/group`.
export const Default: Story = {
	args: {
		error: new CatalogExistsErrorModel("gitlab.example.com/ics", "doc-reader"),
		onCancelClick: () => {},
	},
};
