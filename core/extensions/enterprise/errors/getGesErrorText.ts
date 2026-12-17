import type { GesErrorCode } from "@ext/enterprise/errors/GesError";
import t from "@ext/localization/locale/translate";

export const getGesErrorTitle = (code: GesErrorCode): string => {
	switch (code) {
		case "offline":
			return t("enterprise.admin.errors.causes.offline");
		case "unavailable":
			return t("enterprise.admin.errors.causes.unavailable");
		case "workspace-editor-required":
			return t("enterprise.admin.errors.causes.workspace-editor-required");
		case "group-already-exists":
			return t("enterprise.admin.errors.save-error");
		case "config-storage-unavailable":
			return t("enterprise.admin.errors.causes.config-storage-unavailable");
		case "save-outcome-unknown":
			return t("enterprise.admin.errors.causes.save-outcome-unknown");
		default:
			return t("enterprise.admin.errors.causes.unknown");
	}
};

export const getGesErrorBadgeText = (code: GesErrorCode): string => {
	switch (code) {
		case "offline":
			return t("enterprise.admin.errors.no-connection");
		case "unavailable":
			return t("enterprise.admin.errors.causes.unavailable");
		case "workspace-editor-required":
			return t("enterprise.admin.errors.causes.workspace-editor-required");
		case "config-storage-unavailable":
			return t("enterprise.admin.errors.storage-unavailable");
		case "save-outcome-unknown":
			return t("enterprise.admin.errors.causes.save-outcome-unknown");
		default:
			return t("enterprise.admin.errors.causes.unknown");
	}
};

export const getGesErrorDescription = (code: GesErrorCode, url: string): string => {
	switch (code) {
		case "offline":
			return t("enterprise.admin.errors.descriptions.offline").replace("{url}", url);
		case "unavailable":
			return t("enterprise.admin.errors.descriptions.unavailable").replace("{url}", url);
		case "workspace-editor-required":
			return t("enterprise.admin.errors.descriptions.workspace-editor-required");
		case "group-archive-refused":
			return t("enterprise.admin.errors.descriptions.group-archive-refused");
		case "group-already-exists":
			return t("enterprise.admin.groups.errors.exists");
		case "config-storage-unavailable":
			return t("enterprise.admin.errors.descriptions.config-storage-unavailable");
		case "save-outcome-unknown":
			return t("enterprise.admin.errors.descriptions.save-outcome-unknown");
		default:
			return t("enterprise.admin.errors.descriptions.unknown");
	}
};

export const getTabErrorText = (code: GesErrorCode, url: string): string =>
	`${t("enterprise.admin.errors.loading-settings")}. ${getGesErrorDescription(code, url)}`;

export const getSaveErrorText = (code: GesErrorCode, url: string): string =>
	code === "save-outcome-unknown"
		? getGesErrorDescription(code, url)
		: `${t("enterprise.admin.errors.save-error")}. ${getGesErrorDescription(code, url)}`;
