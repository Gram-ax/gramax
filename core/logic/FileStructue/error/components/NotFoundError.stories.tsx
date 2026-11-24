import { ArticleNotFoundDialog } from "@core/FileStructue/error/components/NotFoundError";
import { withDialog } from "@sb/harness";
import type { Meta, StoryObj } from "@storybook/react-vite";

/** Presentational part only: the wiring needs the catalog store and the router. */
const meta = {
	title: "core/logic/FileStructue/error/ArticleNotFound",
	component: ArticleNotFoundDialog,
	decorators: [withDialog],
	parameters: { layout: "fullscreen" },
} satisfies Meta<typeof ArticleNotFoundDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = { args: { onCancel: () => {}, onRefresh: () => {} } };
