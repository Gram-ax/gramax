import { useDirectoryNames } from "@ext/enterprise/components/admin/hooks/useDirectoryNames";
import type { PaginatedItemsResponse } from "@ext/enterprise/components/admin/settings/metrics/components/filters/hooks/useInfiniteSelectList";
import type { MetricsUsersResponse } from "@ext/enterprise/components/admin/settings/metrics/types";
import t from "@ext/localization/locale/translate";
import { PersonLabel } from "@ui-kit/PersonLabel";
import { useCallback, useEffect } from "react";

export const useMetricsUserOptions = (
	getMetricsUsers: (search?: string, limit?: number, cursor?: number) => Promise<MetricsUsersResponse | null>,
	selected: string[] = [],
) => {
	const { learn, nameOf } = useDirectoryNames();

	useEffect(() => {
		if (selected.length) void learn(selected);
	}, [learn, selected]);

	const fetchItems = useCallback(
		async (search?: string, limit?: number, cursor?: number): Promise<PaginatedItemsResponse | null> => {
			const result = await getMetricsUsers(search, limit, cursor);
			if (!result) return null;
			void learn(result.users);
			return { items: result.users, hasMore: result.hasMore, nextCursor: result.nextCursor };
		},
		[getMetricsUsers, learn],
	);

	const renderItem = useCallback(
		(mail: string) =>
			mail ? (
				<PersonLabel mail={mail} name={nameOf(mail)} />
			) : (
				<PersonLabel mail="" name={t("metrics.filters.users.anonymous")} />
			),
		[nameOf],
	);

	return { fetchItems, renderItem };
};
