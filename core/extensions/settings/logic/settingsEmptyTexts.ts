import t from "@ext/localization/locale/translate";

export const settingsSearchEmpty = (query: string) => ({
	title: t("settings-empty.search.title"),
	description: t("settings-empty.search.description", { query }),
});
