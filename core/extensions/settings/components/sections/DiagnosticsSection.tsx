import { useIsWindowsDesktop } from "@core-ui/hooks/useIsWindowsDesktop";
import { SectionContainer } from "@ext/catalog/actions/propsEditor/components/Sections/SectionContainer";
import t from "@ext/localization/locale/translate";
import SectionHeader from "@ext/settings/components/SectionHeader";
import SwitchSettingField from "@ext/settings/components/SwitchSettingField";
import { Divider } from "@ui-kit/Divider";
import { Field } from "@ui-kit/Field";
import ExportLogsButton from "./ExportLogsButton";
import LogLevelSelect from "./LogLevelSelect";
import ShowLogsButton from "./ShowLogsButton";

const DiagnosticsSection = () => {
	const isWindowsDesktop = useIsWindowsDesktop();

	return (
		<SectionContainer
			header={
				<SectionHeader
					description={t("app-settings.sections.diagnostics.description")}
					title={t("app-settings.sections.diagnostics.title")}
				/>
			}
		>
			<Field
				control={() => <LogLevelSelect className="w-full shrink-0" />}
				description={t("log-level.description")}
				labelClassName="w-[30%] shrink-0"
				layout="horizontal"
				title={t("log-level.title")}
			/>
			<SwitchSettingField
				description={t("app-settings.diagnostics.logging.console-description")}
				fallbackValue
				name="logging.console"
				title={t("app-settings.diagnostics.logging.console")}
			/>
			<Divider />
			<Field
				control={() => (
					<div className="flex flex-wrap gap-2">
						<ExportLogsButton className="w-fit" endIcon="chevron-down" iconClassName="text-muted" />
						{isWindowsDesktop && <ShowLogsButton />}
					</div>
				)}
				description={t("app-settings.diagnostics.troubleshooting.description")}
				labelClassName="w-[30%] shrink-0"
				layout="horizontal"
				title={t("app-settings.diagnostics.troubleshooting.title")}
			/>
		</SectionContainer>
	);
};

export default DiagnosticsSection;
