import type { TranslationKey } from "@ext/localization/locale/translate";
import type { SettingDefinition } from "@ext/settings/components/shared";
import { SERVICE_SETTING_KEYS } from "@ext/settings/logic/formSchema";
import type { WorkspaceTab } from "@ext/workspace/components/EditWorkspaceFormBody";

const serviceSettings = Object.fromEntries(
	SERVICE_SETTING_KEYS.map((key) => [
		`settings.services.${key}.endpoint`,
		{
			location: "services",
			title: `app-settings.services.${key}.title` as TranslationKey,
			description: `app-settings.services.${key}.description` as TranslationKey,
		},
	]),
) as Record<string, SettingDefinition<WorkspaceTab>>;

export const WORKSPACE_SETTINGS: Record<string, SettingDefinition<WorkspaceTab>> = {
	name: { location: "general", title: "name", keywords: ["название", "name"] },
	icon: { location: "general", title: "icon", keywords: ["иконка", "icon"] },
	"logo.light": {
		location: "appearance",
		title: "file-input.logo-light",
		description: "file-input.both-themes-if-no-dark",
		keywords: ["логотип", "logo"],
	},
	"logo.dark": { location: "appearance", title: "file-input.logo-dark", description: "file-input.dark-theme-only" },
	cssStyles: {
		location: "appearance",
		title: "workspace.css-style",
		description: "workspace.css-styles-description",
	},
	...serviceSettings,
	"ai.endpoint": {
		location: "ai",
		title: "workspace.ai-server-url",
		description: "workspace.ai-server-url-description",
		keywords: ["ии", "ai"],
	},
	"ai.token": {
		location: "ai",
		title: "workspace.ai-server-token",
		description: "workspace.ai-server-token-description",
	},
};
