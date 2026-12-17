import { ClientCacheZone, clientCache } from "@core-ui/cache/ClientCache";
import { useSettings } from "@ext/enterprise/components/admin/contexts/SettingsContext";
import { useCallback } from "react";
import type { QuizFormSummary } from "../types/QuizComponentTypes";

export const useCachedQuizForms = () => {
	const { gesUrl, getQuizForms } = useSettings();

	const load = useCallback(
		(fresh = false): Promise<QuizFormSummary[]> => {
			if (fresh) clientCache.clear(ClientCacheZone.QuizForms);
			return clientCache.getOrCreate(ClientCacheZone.QuizForms, gesUrl, getQuizForms);
		},
		[gesUrl, getQuizForms],
	);

	return load;
};
