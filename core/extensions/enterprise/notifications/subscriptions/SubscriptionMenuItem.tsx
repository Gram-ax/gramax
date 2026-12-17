import t from "@ext/localization/locale/translate";
import { DropdownMenuItem } from "@ui-kit/Dropdown";
import { Icon } from "@ui-kit/Icon";
import { openNotificationSettings } from "./openNotificationSettings";

export const SubscriptionMenuItem = ({
	itemRefPath,
	itemActions,
}: {
	itemRefPath?: string;
	itemActions?: Parameters<typeof openNotificationSettings>[2];
}) => (
	<DropdownMenuItem onSelect={() => openNotificationSettings(itemRefPath, undefined, itemActions)}>
		<Icon icon="bell-dot" />
		{t("notifications.subscriptions.menu-item")}
	</DropdownMenuItem>
);
