import t from "@ext/localization/locale/translate";
import { type SettingDefinition, translateSettings, useSettingsSearch } from "@ext/settings/components/shared";
import { useCallback, useMemo, useState } from "react";
import { findSidebarItemLabel, type SidebarItem } from "./AppSettingsSidebarTabsRenderer";

type UseSidebarSettingsSearchParams<Tab extends string> = {
	definitions: Record<string, SettingDefinition<Tab>>;
	tabItems: SidebarItem[];
	openTab: (tab: Tab) => void;
	isAvailable?: (id: string) => boolean;
};

const collectTabKeys = (items: SidebarItem[]) =>
	new Set(
		items.flatMap((item) => [item.key, ...(item.type === "button" ? (item.children ?? []) : []).map((c) => c.key)]),
	);

export const useSidebarSettingsSearch = <Tab extends string>({
	definitions,
	tabItems,
	openTab,
	isAvailable,
}: UseSidebarSettingsSearchParams<Tab>) => {
	const [query, setQuery] = useState("");
	const settings = useMemo(() => {
		const tabKeys = collectTabKeys(tabItems);
		return translateSettings(definitions, t).filter(
			(setting) => tabKeys.has(setting.location) && (isAvailable?.(setting.id) ?? true),
		);
	}, [definitions, tabItems, isAvailable]);
	const locationLabel = useCallback((tab: Tab) => findSidebarItemLabel(tabItems, tab), [tabItems]);

	return useSettingsSearch({ query, onQueryChange: setQuery, settings, locationLabel, openLocation: openTab });
};
