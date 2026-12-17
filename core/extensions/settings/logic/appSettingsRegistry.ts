import type { TranslationKey } from "@ext/localization/locale/translate";
import type { SettingDefinition } from "@ext/settings/components/shared";
import { type AppSettingsTab, SERVICE_SETTING_KEYS } from "./formSchema";

const serviceSettings = Object.fromEntries(
	SERVICE_SETTING_KEYS.map((key) => [
		`services.${key}.endpoint`,
		{
			location: "services",
			title: `app-settings.services.${key}.title` as TranslationKey,
			description: `app-settings.services.${key}.description` as TranslationKey,
		},
	]),
) as Record<string, SettingDefinition<AppSettingsTab>>;

export const APP_SETTINGS: Record<string, SettingDefinition<AppSettingsTab>> = {
	"general.language": {
		location: "general",
		title: "app-settings.general.language.title",
		keywords: ["язык", "language"],
	},
	"general.theme": {
		location: "general",
		title: "app-settings.general.theme.title",
		keywords: ["тема", "theme", "dark"],
	},
	"compress-images.enabled": {
		location: "general",
		title: "app-settings.compress-images.enabled",
		description: "app-settings.compress-images.enabled-description",
	},
	"page:notifications": {
		location: "notifications",
		title: "app-settings.tabs.notifications",
		description: "notifications.subscriptions.personal-description",
	},
	...serviceSettings,
	"page:keys-passwords": { location: "keys-passwords", title: "app-settings.tabs.keys-passwords" },
	"page:updates": { location: "updates", title: "app-settings.tabs.updates", keywords: ["обновления", "updates"] },
	"log-level": { location: "diagnostics", title: "log-level.title", description: "log-level.description" },
	"logging.console": {
		location: "diagnostics",
		title: "app-settings.diagnostics.logging.console",
		description: "app-settings.diagnostics.logging.console-description",
	},
	troubleshooting: {
		location: "diagnostics",
		title: "app-settings.diagnostics.troubleshooting.title",
		description: "app-settings.diagnostics.troubleshooting.description",
		keywords: ["логи", "logs"],
	},
	"page:experimental-features": {
		location: "experimental-features",
		title: "app-settings.tabs.experimental-features",
	},
	"contentCompare.sensitivity": {
		location: "contentCompare",
		title: "app-settings.content-compare.sensitivity.title",
		description: "app-settings.content-compare.sensitivity.description",
	},
	"contentCompare.collapseThreshold": {
		location: "contentCompare",
		title: "app-settings.content-compare.collapse-threshold.title",
		description: "app-settings.content-compare.collapse-threshold.description",
	},
};
