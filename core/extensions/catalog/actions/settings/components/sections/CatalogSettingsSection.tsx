import type { FormData } from "@ext/catalog/actions/propsEditor/logic/createFormSchema";
import type { SettingsTab } from "@ext/catalog/actions/settings/logic/catalogSettingsTabs";
import UploadArticleIcon from "@ext/markdown/elements/icon/edit/components/UploadArticleIcon";
import type { ReactNode } from "react";
import type { UseFormReturn } from "react-hook-form";
import { CatalogSettingRow } from "../CatalogSettingRow";
import { StorageUsageStats } from "../StorageUsageStats";
import { AdvancedSettings } from "./AdvancedSettings";
import { GeneralSettings } from "./GeneralSettings";
import { LanguageSettings } from "./LanguageSettings";
import { LfsSettings, type LfsSettingsProps } from "./LfsSettings";
import { PortalSettings } from "./PortalSettings";
import { RepositorySettings } from "./RepositorySettings";

export type CatalogSettingsSectionProps = Omit<LfsSettingsProps, "form"> & {
	tab: SettingsTab;
	form: UseFormReturn<FormData>;
	onClose: () => void;
	hideOpenInGit?: boolean;
	titleRetry?: ReactNode;
};

export const CatalogSettingsSection = ({
	tab,
	form,
	onClose,
	hideOpenInGit,
	titleRetry,
	...lfs
}: CatalogSettingsSectionProps) => {
	switch (tab) {
		case "general":
			return <GeneralSettings form={form} titleRetry={titleRetry} />;
		case "storage":
			return <RepositorySettings hideOpenInGit={hideOpenInGit} onClose={onClose} />;
		case "language":
			return <LanguageSettings form={form} />;
		case "icons":
			return <CatalogSettingRow control={<UploadArticleIcon form={form} />} id="icons" />;
		case "advanced":
			return <AdvancedSettings />;
		case "lfs":
			return <LfsSettings form={form} {...lfs} />;
		case "portal":
			return <PortalSettings form={form} />;
		case "storageUsage":
			return <CatalogSettingRow control={<StorageUsageStats />} hideText id="storageUsage" />;
	}
};
