import { Button } from "@ext/enterprise/components/admin/ui-kit/Button";
import t from "@ext/localization/locale/translate";
import { useState } from "react";
import type { SummaryOf } from "../../../analytics/questionSummaries";
import { formatInt, formatShare } from "../../format";
import { countOf } from "../../plural";
import { BarRow } from "./BarRow";

const STEP = 8;
const base = "enterprise.admin.quiz.dashboard.widget";

interface UserTopProps {
	summary: SummaryOf<"user">;
	selected: ReadonlySet<string>;
	onToggle: (email: string) => void;
}

export const UserTop = ({ summary, selected, onToggle }: UserTopProps) => {
	const [shown, setShown] = useState(STEP);
	const visible = summary.top.slice(0, shown);
	const max = Math.max(1, ...summary.top.map((item) => item.count));
	return (
		<div className="flex flex-col gap-2">
			<span className="text-sm text-muted">
				{t(`${base}.user-summary`, {
					people: countOf(summary.people, "person"),
					mentions: formatInt(summary.mentions),
				})}
			</span>
			<div className="flex flex-col">
				{visible.map((item) => (
					<BarRow
						dimmed={selected.size > 0 && !selected.has(item.email)}
						emphasis={formatShare(item.count, summary.answered)}
						key={item.email}
						label={item.name}
						onClick={() => onToggle(item.email)}
						ratio={item.count / max}
						selected={selected.has(item.email)}
						sub={item.name === item.email ? undefined : item.email}
						value={String(item.count)}
					/>
				))}
			</div>
			{summary.top.length > shown && (
				<Button
					className="self-start"
					onClick={() => setShown((prev) => prev + STEP)}
					size="sm"
					variant="outline"
				>
					{t(`${base}.more`, { n: summary.top.length - shown })}
				</Button>
			)}
		</div>
	);
};
