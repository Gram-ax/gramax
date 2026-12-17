import { EnterpriseAuthResult } from "@ext/enterprise/types/EnterpriseAuthResult";
import t from "@ext/localization/locale/translate";

export type WorkspaceSettingsButton = {
	icon?: string;
	disabled: boolean;
	tooltip?: string;
};

export const getWorkspaceSettingsButton = (
	status: EnterpriseAuthResult | undefined,
	gesUrl?: string,
): WorkspaceSettingsButton => {
	const loading = status === EnterpriseAuthResult.Loading;
	return {
		icon: status === EnterpriseAuthResult.Forbidden ? undefined : loading ? "loader" : "settings",
		disabled: !!gesUrl && !loading && status !== EnterpriseAuthResult.Permitted,
		tooltip: status === EnterpriseAuthResult.Error ? t("enterprise.edit-workspace.error-get-edit-info") : undefined,
	};
};
