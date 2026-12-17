import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { NotificationSettingsView } from "./NotificationSettingsView";
import type { SubscriptionSelection, SubscriptionSettings } from "./types";

const base: SubscriptionSettings = {
	target: {
		resourceId: "bank/cards",
		path: "cards/_index.md",
		nodeKind: "section",
		title: "Кредитная карта «Жизнь»",
	},
	hasChildren: true,
	mainBranch: "master",
	currentBranch: "master",
	enabled: true,
	includeComments: false,
	via: [],
	subscribers: [
		{ kind: "user", value: "igor.petrov@bank.ru", name: "Игорь Петров" },
		{ kind: "group", value: "support", name: "Support" },
	],
	canManage: true,
	legacyImported: true,
};
const Stand = ({
	patch = {},
	loading = false,
	unavailable = false,
}: {
	patch?: Partial<SubscriptionSettings>;
	loading?: boolean;
	unavailable?: boolean;
}) => {
	const settings = { ...base, ...patch };
	const [selection, setSelection] = useState<SubscriptionSelection>({
		enabled: settings.enabled,
		includeComments: settings.includeComments,
		...(settings.canManage && { subscribers: settings.subscribers }),
	});
	return (
		<NotificationSettingsView
			canManageSubscribers={settings.canManage}
			databaseNotConfigured={false}
			itemRefPath="cards/_index.md"
			loadFailed={unavailable}
			loading={loading}
			notifyError={() => undefined}
			onClose={() => undefined}
			preview={async () => undefined}
			retry={() => undefined}
			save={async () => true}
			saving={false}
			search={async () => [
				{ kind: "user", value: "maria@bank.ru", name: "Мария Иванова", hasAccess: true },
				{ kind: "user", value: "ivan@bank.ru", name: "Иван Козлов", hasAccess: false },
				{ kind: "group", value: "operators", name: "Операторы", hasAccess: true },
			]}
			selection={selection}
			setSelection={setSelection}
			settings={unavailable ? null : settings}
		/>
	);
};
const meta = {
	title: "core/extensions/enterprise/notifications/NotificationSettings",
	component: Stand,
	parameters: { layout: "fullscreen" },
} satisfies Meta<typeof Stand>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Editor: Story = {};
export const Reader: Story = { args: { patch: { canManage: false, subscribers: [] } } };
export const ThroughGroup: Story = {
	args: { patch: { canManage: false, via: [{ title: "Support", path: "cards/_index.md", kind: "group" }] } },
};
export const ThroughCatalog: Story = {
	args: { patch: { canManage: false, via: [{ title: "Кредитные инструменты", path: "", kind: "catalog" }] } },
};
export const MissingMainBranch: Story = { args: { patch: { mainBranch: null } } };
export const Loading: Story = { args: { loading: true } };
export const Unavailable: Story = { args: { unavailable: true } };
