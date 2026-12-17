import { useSettings } from "@ext/enterprise/components/admin/contexts/SettingsContext";
import type { PaginatedItemsResponse } from "@ext/enterprise/components/admin/settings/metrics/components/filters/hooks/useInfiniteSelectList";
import { PersonLabel } from "@ui-kit/PersonLabel";
import { useCallback, useState } from "react";
import type { FeedbackKind, ReportOptionsList } from "../reportTypes";

interface OptionNames {
	label: string;
	hint?: string;
}

// The standard submenu draws a plain string, so the hint that tells two equal names apart goes in brackets.
const optionLabel = ({ label, hint }: OptionNames) => (hint ? `${label} (${hint})` : label);

export const useReportOptions = (kind: FeedbackKind, list: ReportOptionsList) => {
	const { getFeedbackReportOptions } = useSettings();
	const [labels, setLabels] = useState<ReadonlyMap<string, OptionNames>>(new Map());

	const fetchItems = useCallback(
		async (search?: string, limit?: number, cursor?: number): Promise<PaginatedItemsResponse | null> => {
			const page = await getFeedbackReportOptions(list, { kind, search, limit, cursor });
			if (!page) return null;
			setLabels(
				(known) =>
					new Map([
						...known,
						...page.items.map(({ value, label, hint }) => [value, { label, hint }] as const),
					]),
			);
			return { items: page.items.map(({ value }) => value), hasMore: page.hasMore, nextCursor: page.nextCursor };
		},
		[getFeedbackReportOptions, kind, list],
	);

	const getItemLabel = useCallback((value: string) => optionLabel(labels.get(value) ?? { label: value }), [labels]);

	// An author is named with the mail as the hint, or by the mail alone.
	const renderAuthor = useCallback(
		(value: string) => {
			const { label, hint } = labels.get(value) ?? { label: value };
			return hint ? <PersonLabel mail={hint} name={label} /> : <PersonLabel mail={label} />;
		},
		[labels],
	);

	return { fetchItems, getItemLabel, renderItem: list === "authors" ? renderAuthor : undefined };
};
