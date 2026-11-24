import { useSettings } from "@ext/enterprise/components/admin/contexts/SettingsContext";
import { useAlertMessage } from "@ext/enterprise/components/admin/hooks/useAlertMessage";
import { useTabGuard } from "@ext/enterprise/components/admin/hooks/useTabGuard";
import { toGesErrorCode } from "@ext/enterprise/errors/GesError";
import { getGesErrorBadgeText, getGesErrorTitle, getSaveErrorText } from "@ext/enterprise/errors/getGesErrorText";
import { Page } from "@ext/enterprise/types/Page";
import { useCallback, useState } from "react";
import { useSuggestionsDraft } from "./useSuggestionsDraft";
import { useSynonymsDraft } from "./useSynonymsDraft";

export const useSearchViewModel = () => {
	const { settings, gesUrl, update, ensureLoaded, isInitialLoading, isRefreshing, getTabError } = useSettings();
	const saved = settings?.search;
	const suggestions = useSuggestionsDraft(saved?.suggestions);
	const synonyms = useSynonymsDraft(saved?.synonyms);
	const [isSaving, setIsSaving] = useState(false);
	const saveError = useAlertMessage();

	const edited = suggestions.settings && { suggestions: suggestions.settings, synonyms: synonyms.settings };
	const isChanged = Boolean(saved && edited) && JSON.stringify(edited) !== JSON.stringify(saved);
	const isValid = suggestions.invalid.size === 0 && synonyms.isValid;

	/** `false` when nothing was saved, so the caller can keep the user on the page. */
	const save = useCallback(async (): Promise<boolean> => {
		if (!edited || !isValid) return false;
		saveError.hide();
		setIsSaving(true);
		try {
			await update("search", edited);
			return true;
		} catch (e) {
			const code = toGesErrorCode(e);
			saveError.alert(getSaveErrorText(code, gesUrl), getGesErrorTitle(code), getGesErrorBadgeText(code));
			return false;
		} finally {
			setIsSaving(false);
		}
	}, [edited, isValid, update, saveError.hide, saveError.alert, gesUrl]);

	useTabGuard({
		page: Page.SEARCH,
		hasChanges: () => !isInitialLoading("search") && isChanged,
		onSave: async () => {
			await save();
		},
		onDiscard: () => {
			suggestions.discard();
			synonyms.discard();
		},
	});

	return {
		suggestions,
		synonyms,
		isSaving,
		form: {
			tabError: getTabError("search"),
			isInitialLoading: isInitialLoading("search"),
			isRefreshing: isRefreshing("search"),
			isSaveDisabled: !isChanged || isSaving || !isValid,
			isSaving,
			saveError,
			onSave: () => void save(),
			retry: () => ensureLoaded("search", true),
		},
	};
};
