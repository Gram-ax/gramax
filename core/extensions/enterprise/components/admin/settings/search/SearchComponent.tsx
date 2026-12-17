import { SettingsPageLayout } from "@ext/enterprise/components/admin/ui-kit/SettingsPageLayout";
import { Page } from "@ext/enterprise/types/Page";
import { useSearchViewModel } from "./hooks/useSearchViewModel";
import { SuggestionsSection } from "./SuggestionsSection";
import { SynonymsSection } from "./SynonymsSection";

const SearchComponent = () => {
	const { suggestions, synonyms, isSaving, form } = useSearchViewModel();

	return (
		<SettingsPageLayout
			contentClassName="space-y-0"
			isInitialLoading={form.isInitialLoading}
			isRefreshing={form.isRefreshing}
			isSaveDisabled={form.isSaveDisabled}
			isSaving={form.isSaving}
			onRetry={form.retry}
			onSave={form.onSave}
			page={Page.SEARCH}
			saveError={form.saveError}
			tabError={form.tabError}
		>
			<SuggestionsSection isSaving={isSaving} suggestions={suggestions} />
			<SynonymsSection isSaving={isSaving} synonyms={synonyms} />
		</SettingsPageLayout>
	);
};

export default SearchComponent;
