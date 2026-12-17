import DateLabel from "@components/Atoms/Date";
import type { ReactNode } from "react";

export type EventHistoryItem = { key: string; who?: string; what: string; at: Date; comment?: string };

const EventHistoryRow = ({ item }: { item: EventHistoryItem }) => (
	<div className="flex flex-col gap-1 text-sm">
		<div className="flex items-baseline justify-between gap-3">
			<span className="min-w-0 text-muted">
				{item.who && <span className="font-medium text-primary-fg">{item.who} </span>}
				{item.what}
			</span>
			<span className="shrink-0 text-xs text-muted">
				<DateLabel date={item.at} />
			</span>
		</div>
		{item.comment && (
			<p className="whitespace-pre-wrap break-words rounded-lg rounded-tl-none border border-secondary-border bg-primary-bg px-2.5 py-1.5">
				{item.comment}
			</p>
		)}
	</div>
);

interface EventHistoryProps {
	title: string;
	items?: EventHistoryItem[];
	empty?: ReactNode;
	children?: ReactNode;
}

/**
 * Shared event history panel ported from `ApprovalHistory` (`epic/approvals`).
 * TODO: Once `epic/approvals` is merged, keep this component in sync with `ApprovalHistory` (or reuse it there) so there is no divergence.
 */
export const EventHistory = ({ title, items, empty, children }: EventHistoryProps) => (
	<div className="flex max-h-96 w-full min-w-0 flex-col">
		<span className="shrink-0 px-3 pb-2 pt-3 text-sm font-semibold">{title}</span>
		<div className="flex min-h-0 flex-col gap-3 overflow-y-auto px-3 pb-3">
			{children ?? (items?.length ? items.map((item) => <EventHistoryRow item={item} key={item.key} />) : empty)}
		</div>
	</div>
);
