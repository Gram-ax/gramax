import t from "@ext/localization/locale/translate";
import { FeatureList } from "@ext/toggleFeatures/components/ToggleFeatures";
import { SettingsSection } from "@ui-kit/SettingsWindow";

const ExperimentalSection = () => {
	return (
		<SettingsSection
			description={t("app-settings.sections.experimental-features.description")}
			title={t("app-settings.sections.experimental-features.title")}
		>
			<FeatureList />
		</SettingsSection>
	);
};

export default ExperimentalSection;
