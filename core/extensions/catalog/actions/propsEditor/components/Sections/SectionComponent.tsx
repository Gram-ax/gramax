import type { SettingsTab } from "@ext/catalog/actions/propsEditor/components/Sections";
import type { FormData } from "@ext/catalog/actions/propsEditor/logic/createFormSchema";
import { CatalogSettingsSection } from "@ext/catalog/actions/settings/components/sections/CatalogSettingsSection";
import t from "@ext/localization/locale/translate";
import { SettingsSection } from "@ui-kit/SettingsWindow";
import type { ReactNode } from "react";
import type { UseFormReturn } from "react-hook-form";

interface SectionComponentProps {
	activeTab: SettingsTab;
	form: UseFormReturn<FormData>;
	onClose: () => void;
	hideOpenInGit?: boolean;
	onToggleAutoLfs: (next: boolean) => void;
	autoLfsChecking: boolean;
	lfsKnown: boolean;
	titleRetry?: ReactNode;
}

export const SectionComponent = ({ activeTab, ...props }: SectionComponentProps) => (
	<SettingsSection
		description={t(`forms.catalog-edit-props.tab-descriptions.${activeTab}`)}
		title={t(`forms.catalog-edit-props.tabs.${activeTab}`)}
	>
		<CatalogSettingsSection tab={activeTab} {...props} />
	</SettingsSection>
);
