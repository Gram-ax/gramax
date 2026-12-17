import type { CatalogErrorGroupKey } from "@core/FileStructue/Catalog/CatalogErrorGroups";
import { getGroupName, getGroupRule } from "@ext/healthcheck/logic/groupLabels";
import type { RuleEntry } from "@ext/healthcheck/logic/ruleList";
import { PAGE_SETTING_PREFIX, type SearchableSetting, useSettingsSearch } from "@ext/settings/components/shared";
import { useMemo, useState } from "react";

export const useHealthcheckRuleSearch = (rules: RuleEntry[], openRule: (group: CatalogErrorGroupKey) => void) => {
	const [query, setQuery] = useState("");
	const settings = useMemo<SearchableSetting<CatalogErrorGroupKey>[]>(
		() =>
			rules.map((rule) => ({
				id: `${PAGE_SETTING_PREFIX}${rule.group}`,
				location: rule.group,
				title: getGroupName(rule.group),
				description: getGroupRule(rule.group),
			})),
		[rules],
	);

	return useSettingsSearch({
		query,
		onQueryChange: setQuery,
		settings,
		locationLabel: getGroupName,
		openLocation: openRule,
	});
};
