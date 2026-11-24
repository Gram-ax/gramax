import { OrganizationSettingsEmptyState } from "@ext/enterprise-cloud/components/organizationSettings/components/OrganizationSettingsEmptyState";
import t from "@ext/localization/locale/translate";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";

const meta = {
	title: "core/extensions/enterprise-cloud/OrganizationSettings/ReposEmptyState",
	component: OrganizationSettingsEmptyState,
	parameters: { layout: "fullscreen" },
	args: {
		icon: "git-branch",
		title: t("enterprise-cloud.org-settings.repos.empty-state.title"),
		description: t("enterprise-cloud.org-settings.repos.empty-state.description"),
		action: { label: t("enterprise-cloud.org-settings.repos.add"), onClick: fn() },
	},
	decorators: [
		(Story) => (
			<div className="flex h-screen flex-col p-6">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof OrganizationSettingsEmptyState>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Empty: Story = {};

export const EmptySearch: Story = {
	args: {
		icon: "search-x",
		title: t("enterprise-cloud.org-settings.repos.empty-search.title"),
		description: t("enterprise-cloud.org-settings.repos.empty-search.description", { query: "Документация" }),
		action: undefined,
	},
};
