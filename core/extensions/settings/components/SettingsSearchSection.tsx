import t from "@ext/localization/locale/translate";
import { type SettingsSearch, SettingsSearchResults } from "@ext/settings/components/shared";
import { settingsSearchEmpty } from "@ext/settings/logic/settingsEmptyTexts";
import { SettingsSection } from "@ui-kit/SettingsWindow";
import type { ReactNode } from "react";

export const SettingsSearchSection = ({ search }: { search: SettingsSearch }) => (
	<SettingsSection title={t("search.name")}>
		<SettingsSearchResults
			empty={settingsSearchEmpty(search.query)}
			onSelect={search.selectResult}
			query={search.query}
			results={search.results}
		/>
	</SettingsSection>
);

/** Keeps the form mounted under the results, so a search does not drop unsaved edits. */
export const WithSettingsSearch = ({ search, children }: { search: SettingsSearch; children: ReactNode }) => (
	<>
		{search.isSearching && <SettingsSearchSection search={search} />}
		<div className={search.isSearching ? "hidden" : "contents"}>{children}</div>
	</>
);
