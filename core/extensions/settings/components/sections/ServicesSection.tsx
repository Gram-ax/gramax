import { usePlatform } from "@core-ui/hooks/usePlatform";
import t from "@ext/localization/locale/translate";
import SettingField from "@ext/settings/components/SettingField";
import { AppSettings } from "@ext/settings/levels/app-settings";
import { getSchemaEntry } from "@ext/settings/logic/schemaUtils";
import { ENVIRONMENT_TARGET, Target } from "@ext/settings/logic/settings";
import { Input } from "@ui-kit/Input";
import { SettingsSection } from "@ui-kit/SettingsWindow";

export const SERVICE_FIELDS = [
	{ key: "web-editor", placeholder: "https://app.gram.ax" },
	{ key: "auth", placeholder: "https://gram.ax/auth" },
	{
		key: "diagram-renderer",
		placeholder: "https://app.gram.ax/diagram-renderer",
	},
	{ key: "git-proxy", placeholder: "https://develop.gram.ax/git-proxy" },
] as const;

export const useVisibleServiceKeys = () => {
	const { environment } = usePlatform();
	const target = ENVIRONMENT_TARGET[environment] ?? Target.all;
	return SERVICE_FIELDS.filter(({ key }) => {
		const entry = getSchemaEntry(AppSettings, `services.${key}.endpoint`);
		return entry ? (entry.target & target) !== 0 : true;
	}).map(({ key }) => key);
};

const ServicesSection = ({
	prefix = "services",
	showReset = false,
	disabled = false,
}: {
	prefix?: string;
	showReset?: boolean;
	disabled?: boolean;
}) => {
	const visibleKeys = useVisibleServiceKeys();

	return (
		<SettingsSection
			description={t("app-settings.sections.services.description")}
			title={t("app-settings.sections.services.title")}
		>
			{SERVICE_FIELDS.filter(({ key }) => visibleKeys.includes(key)).map(({ key, placeholder }) => (
				<SettingField
					control={({ field }) => (
						<Input
							className="w-full"
							disabled={disabled}
							placeholder={placeholder}
							{...field}
							value={field.value ?? ""}
						/>
					)}
					description={t(`app-settings.services.${key}.description` as Parameters<typeof t>[0])}
					key={key}
					name={`${prefix}.${key}.endpoint`}
					settingKey={`services.${key}.endpoint`}
					title={t(`app-settings.services.${key}.title` as Parameters<typeof t>[0])}
					withReset={showReset}
				/>
			))}
		</SettingsSection>
	);
};

export default ServicesSection;
