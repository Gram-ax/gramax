import { useIsWindowsDesktop } from "@core-ui/hooks/useIsWindowsDesktop";
import t from "@ext/localization/locale/translate";
import SendLogsButton from "@ext/loggers/diagnostics/components/SendLogsButton";
import SwitchSettingField from "@ext/settings/components/SwitchSettingField";
import { SettingsRow, settingsLabelClassName } from "@ext/settings/components/shared";
import { SettingsSection } from "@ui-kit/SettingsWindow";
import ExportLogsButton from "./ExportLogsButton";
import LogLevelSelect from "./LogLevelSelect";
import ShowLogsButton from "./ShowLogsButton";

const DiagnosticsSection = () => {
	const isWindowsDesktop = useIsWindowsDesktop();

	return (
		<SettingsSection
			description={t("app-settings.sections.diagnostics.description")}
			title={t("app-settings.sections.diagnostics.title")}
		>
			<SettingsRow
				control={<LogLevelSelect className="w-full shrink-0" />}
				controlWidth="field"
				description={t("log-level.description")}
				label={<span className={settingsLabelClassName}>{t("log-level.title")}</span>}
				layout="inline"
				settingId="log-level"
			/>
			<SwitchSettingField
				description={t("app-settings.diagnostics.logging.console-description")}
				fallbackValue
				name="logging.console"
				title={t("app-settings.diagnostics.logging.console")}
			/>
			<SettingsRow
				control={
					<div className="flex flex-wrap gap-2">
						<SendLogsButton />
						<ExportLogsButton className="w-fit" endIcon="chevron-down" iconClassName="text-muted" />
						{isWindowsDesktop && <ShowLogsButton />}
					</div>
				}
				description={t("app-settings.diagnostics.troubleshooting.description")}
				label={
					<span className={settingsLabelClassName}>
						{t("app-settings.diagnostics.troubleshooting.title")}
					</span>
				}
				layout="inline"
				settingId="troubleshooting"
			/>
		</SettingsSection>
	);
};

export default DiagnosticsSection;
