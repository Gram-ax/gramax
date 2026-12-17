import t from "@ext/localization/locale/translate";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { userEvent, within } from "storybook/test";
import { HomeStatusPopover } from "./HomeStatusPopover";
import type { HomeStatus } from "./homeStatus";

const meta = {
	title: "core/HomePage/TopMenu/HomeStatusPopover",
	component: HomeStatusPopover,
	parameters: { layout: "padded" },
	play: async ({ canvasElement }) => {
		await userEvent.click(within(canvasElement).getByRole("button"));
	},
} satisfies Meta<typeof HomeStatusPopover>;

const Preview = ({ statuses }: { statuses: HomeStatus[] }) => (
	<div className="flex min-h-[30rem] items-start justify-end p-4">
		<HomeStatusPopover statuses={statuses} />
	</div>
);

export default meta;
type Story = StoryObj;

const catalogsError = (): HomeStatus => ({
	kind: "error",
	title: t("catalog.available-error.title"),
	retry: { label: t("catalog.available-error.retry"), run: () => {} },
});
const materialsWarning = (code: "network" | "no-access" | "other"): HomeStatus => ({
	kind: "warning",
	title: t("workspace-tools.update-failed.title"),
	text: `${t(`workspace-tools.update-failed.${code}`)} ${t("workspace-tools.update-failed.shown")}`,
	hint: t(`workspace-tools.update-failed.action.${code}`),
});

export const CatalogsError: Story = {
	render: () => <Preview statuses={[catalogsError()]} />,
};
export const CatalogsLoading: Story = {
	render: () => <Preview statuses={[{ kind: "loading", title: t("catalog.available-error.loading") }]} />,
};
export const SharedMaterialsWarning: Story = {
	render: () => <Preview statuses={[materialsWarning("other")]} />,
};
export const SharedMaterialsNetwork: Story = {
	render: () => <Preview statuses={[materialsWarning("network")]} />,
};
export const SharedMaterialsNoAccess: Story = {
	render: () => <Preview statuses={[materialsWarning("no-access")]} />,
};
export const SharedMaterialsLoading: Story = {
	render: () => <Preview statuses={[{ kind: "loading", title: t("workspace-tools.loading") }]} />,
};
export const SharedMaterialsReloading: Story = {
	render: () => <Preview statuses={[{ kind: "loading", title: t("workspace-tools.reload.in-progress") }]} />,
};
export const MultipleSources: Story = {
	render: () => <Preview statuses={[catalogsError(), materialsWarning("other")]} />,
};
export const DetailedRetry: Story = {
	render: () => (
		<Preview
			statuses={[
				{
					...materialsWarning("network"),
					retry: { label: t("catalog.available-error.retry"), run: () => {} },
				},
			]}
		/>
	),
};
