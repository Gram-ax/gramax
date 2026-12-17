import { getDefaultViewFilters } from "@ext/enterprise/components/admin/settings/metrics/filters/constants";
import { useCallback, useState } from "react";
import type { ReportFilters } from "../reportTypes";

const defaultReportFilters = (): ReportFilters => {
	const { interval, startDate, endDate } = getDefaultViewFilters();
	return { interval, startDate, endDate, search: "", catalogs: [], articles: [], authors: [], status: null };
};

export const useReportFilters = () => {
	const [filters, setFiltersState] = useState(defaultReportFilters);
	const setFilters = useCallback(
		(update: Partial<ReportFilters>) => setFiltersState((previous) => ({ ...previous, ...update })),
		[],
	);
	return { filters, setFilters };
};
