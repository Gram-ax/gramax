import {
	ADMIN_SETTINGS,
	type AdminFieldSettingId,
} from "@ext/enterprise/components/admin/search/adminSettingsRegistry";
import t from "@ext/localization/locale/translate";
import { SettingsRow, type SettingsRowProps, settingsLabelClassName } from "@ext/settings/components/shared";
import { TextOverflowTooltip } from "@ui-kit/Tooltip";
import type { ReactNode } from "react";

type AdminSettingRowProps = Omit<SettingsRowProps, "settingId" | "label" | "description"> & {
	id: AdminFieldSettingId;
	hideText?: boolean;
};

export const AdminSettingRow = ({ id, hideText, ...row }: AdminSettingRowProps) => {
	const { title, description } = ADMIN_SETTINGS[id];

	return (
		<SettingsRow
			{...row}
			description={!hideText && description && t(description)}
			label={!hideText && <span className={settingsLabelClassName}>{t(title)}</span>}
			settingId={id}
		/>
	);
};

export const SettingValue = ({ children }: { children: ReactNode }) => (
	<TextOverflowTooltip className="text-sm text-primary-fg">{children}</TextOverflowTooltip>
);
