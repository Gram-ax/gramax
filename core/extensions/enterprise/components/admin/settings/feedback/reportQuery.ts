import { periodOfDays } from "./reportPeriod";
import type { DateOrder, ReportFilters, ReportQuery } from "./reportTypes";

export const reportQuery = (filters: ReportFilters, order: DateOrder): ReportQuery => ({
	catalog: filters.catalogs,
	article: filters.articles,
	author: filters.authors,
	search: filters.search,
	...(filters.status && { status: filters.status }),
	order,
	...periodOfDays(filters.startDate, filters.endDate),
});
