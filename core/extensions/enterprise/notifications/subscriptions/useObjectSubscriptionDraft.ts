import { useEffect, useState } from "react";
import { hasSubscriptionChanges, useSubscriptionSettings } from "./useSubscriptionSettings";

export const useObjectSubscriptionDraft = (path: string, active: boolean) => {
	const [visited, setVisited] = useState(false);
	useEffect(() => {
		if (active) setVisited(true);
	}, [active]);

	const state = useSubscriptionSettings(path, visited || active);
	const { settings, selection } = state;
	const dirty = hasSubscriptionChanges(settings, selection);
	const saveChanges = async () => {
		if (!dirty) return true;
		try {
			return await state.save();
		} catch (error) {
			state.notifyError(error);
			return false;
		}
	};
	const unavailable =
		state.loading ||
		state.loadFailed ||
		state.saving ||
		!selection ||
		!settings?.mainBranch ||
		!settings.legacyImported;
	return { state, dirty, saveChanges, unavailable };
};
