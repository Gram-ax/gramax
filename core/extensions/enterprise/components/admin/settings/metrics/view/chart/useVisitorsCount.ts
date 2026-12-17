import { useSettings } from "@ext/enterprise/components/admin/contexts/SettingsContext";
import { useEffect, useState } from "react";
import type { AnonymousFilter } from "../../filters";

interface VisitorsCountFilter {
	startDate: string;
	endDate: string;
	articleIds?: number[];
	userEmails?: string[];
	anonymousFilter?: AnonymousFilter;
	catalogFilter?: string[];
}

/** How many different visitors the period had: the chart counts them per day, and a person returns on several days. */
export const useVisitorsCount = (filter: VisitorsCountFilter) => {
	const { getMetricsVisitorsCount } = useSettings();
	const { startDate, endDate, articleIds, userEmails, anonymousFilter, catalogFilter } = filter;
	const [count, setCount] = useState<number | null>(null);

	const articleIdsKey = articleIds?.join(",");
	const userEmailsKey = userEmails?.join(",");
	const catalogFilterKey = catalogFilter?.join(",");

	// biome-ignore lint/correctness/useExhaustiveDependencies: arrays are compared by their joined keys
	useEffect(() => {
		let isStale = false;
		void getMetricsVisitorsCount(startDate, endDate, articleIds, userEmails, anonymousFilter, catalogFilter).then(
			(visitors) => {
				if (!isStale) setCount(visitors);
			},
		);
		return () => {
			isStale = true;
		};
	}, [startDate, endDate, articleIdsKey, userEmailsKey, anonymousFilter, catalogFilterKey]);

	return count;
};
