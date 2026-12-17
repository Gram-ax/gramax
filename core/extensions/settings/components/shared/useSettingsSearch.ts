import { type KeyboardEvent, useCallback, useMemo } from "react";
import type { SettingsSearchResult } from "./SettingsSearchResults";
import { type SearchableSetting, searchSettings } from "./searchSettings";
import { useRevealSetting } from "./useRevealSetting";

export const PAGE_SETTING_PREFIX = "page:";

type UseSettingsSearchParams<Location extends string> = {
	query: string;
	onQueryChange: (query: string) => void;
	settings: SearchableSetting<Location>[];
	locationLabel: (location: Location) => string;
	openLocation: (location: Location) => unknown;
};

export const useSettingsSearch = <Location extends string>({
	query,
	onQueryChange,
	settings,
	locationLabel,
	openLocation,
}: UseSettingsSearchParams<Location>) => {
	const isSearching = query.trim().length > 0;

	const results = useMemo<SettingsSearchResult[]>(
		() =>
			searchSettings(settings, query).map((match) => ({
				id: match.id,
				title: match.title,
				description: match.description,
				location: locationLabel(match.location),
			})),
		[settings, query, locationLabel],
	);

	const { rootRef, scrollRef, reveal } = useRevealSetting();
	const selectResult = useCallback(
		async (id: string) => {
			const setting = settings.find((candidate) => candidate.id === id);
			if (!setting) return;
			onQueryChange("");
			await openLocation(setting.location);
			if (!id.startsWith(PAGE_SETTING_PREFIX)) reveal(id);
		},
		[settings, onQueryChange, openLocation, reveal],
	);

	const onEscapeKeyDown = useCallback(
		(event: KeyboardEvent | globalThis.KeyboardEvent) => {
			if (!isSearching) return;
			event.preventDefault();
			onQueryChange("");
		},
		[isSearching, onQueryChange],
	);

	return { query, setQuery: onQueryChange, isSearching, results, selectResult, rootRef, scrollRef, onEscapeKeyDown };
};

export type SettingsSearch = ReturnType<typeof useSettingsSearch>;
