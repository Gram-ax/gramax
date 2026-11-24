import FetchService from "@core-ui/ApiServices/FetchService";
import { ClientCacheZone, clientCache } from "@core-ui/cache/ClientCache";
import { useApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import { GesError, gesErrorCodeByStatus } from "@ext/enterprise/errors/GesError";
import type { QuizUser } from "@ext/markdown/elements/answer/types";
import { useCallback } from "react";

export const normalizeQuizUserQuery = (query: string): string => query.trim().toLowerCase();

export const searchQuizUsersCached = (
	query: string,
	load: (query: string) => Promise<QuizUser[]>,
): Promise<QuizUser[]> =>
	clientCache.getOrCreate(ClientCacheZone.QuizUsers, normalizeQuizUserQuery(query), async () => {
		const users = await load(query.trim());
		if (!Array.isArray(users)) throw new Error("quiz-users-search-failed");
		return users;
	});

export const useQuizUserSearch = () => {
	const apiUrlCreator = useApiUrlCreator();
	return useCallback(
		(query: string) =>
			searchQuizUsersCached(query, async (q) => {
				const res = await FetchService.fetch<QuizUser[]>(
					apiUrlCreator.searchQuizUsers(q),
					undefined,
					undefined,
					undefined,
					false,
				);
				if (!res.ok) throw new GesError(gesErrorCodeByStatus(res.status));
				return await res.json();
			}),
		[apiUrlCreator],
	);
};
