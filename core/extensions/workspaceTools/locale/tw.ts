import UiLanguage from "@ext/localization/core/model/Language";
import { getCurrentLanguage } from "@ext/localization/locale/translate";
import en from "./en";
import ru, { type WorkspaceToolsKey } from "./ru";

const dictionaries: Record<UiLanguage, Record<WorkspaceToolsKey, string>> = {
	[UiLanguage.ru]: ru,
	[UiLanguage.en]: en,
};

export const tw = (key: WorkspaceToolsKey): string => (dictionaries[getCurrentLanguage()] ?? en)[key];

export const inEveryLanguage = (key: WorkspaceToolsKey): Record<UiLanguage, string> => ({
	[UiLanguage.ru]: ru[key],
	[UiLanguage.en]: en[key],
});

export type { WorkspaceToolsKey };
