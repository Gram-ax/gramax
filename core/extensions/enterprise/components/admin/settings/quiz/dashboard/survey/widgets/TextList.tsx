import Date from "@components/Atoms/Date";
import { Button } from "@ext/enterprise/components/admin/ui-kit/Button";
import t from "@ext/localization/locale/translate";
import { Input } from "@ui-kit/Input";
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui-kit/Tooltip";
import { useMemo, useState } from "react";
import { splitByQuery } from "../../../analytics/highlight";
import type { SummaryOf } from "../../../analytics/questionSummaries";

const STEP = 8;
const base = "enterprise.admin.quiz.dashboard.widget";

const Highlighted = ({ text, query }: { text: string; query: string }) => (
	<>
		{splitByQuery(text, query).map((part, index) =>
			part.match ? (
				// biome-ignore lint/suspicious/noArrayIndexKey: parts have no identity and never reorder
				<mark className="rounded-sm bg-status-warning-bg text-inherit" key={index}>
					{part.text}
				</mark>
			) : (
				part.text
			),
		)}
	</>
);

interface TextListProps {
	summary: SummaryOf<"text">;
	nameOf?: (mail: string) => string;
	onOpenAttempt?: (answerId: number, userMail: string) => void;
}

export const TextList = ({ summary, nameOf, onOpenAttempt }: TextListProps) => {
	const [search, setSearch] = useState("");
	const [shown, setShown] = useState(STEP);
	const items = useMemo(() => {
		const query = search.trim().toLowerCase();
		const matching = query
			? summary.items.filter((item) => {
					const name = nameOf?.(item.userMail) ?? "";
					return (
						item.text.toLowerCase().includes(query) ||
						item.userMail.toLowerCase().includes(query) ||
						name.toLowerCase().includes(query)
					);
				})
			: summary.items;
		return [...matching].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || b.answerId - a.answerId);
	}, [summary.items, search, nameOf]);

	return (
		<div className="flex flex-col gap-2">
			<Input
				onChange={(event) => {
					setSearch(event.target.value);
					setShown(STEP);
				}}
				placeholder={t(`${base}.text-search`)}
				showClearIcon
				value={search}
			/>
			<ul className="flex flex-col">
				{items.slice(0, shown).map((item) => {
					const rawName = nameOf?.(item.userMail).trim() ?? "";
					const userName = rawName.toLowerCase() === item.userMail.trim().toLowerCase() ? "" : rawName;
					const label = userName || item.userMail;
					const authorNode = onOpenAttempt ? (
						<button
							className="text-link hover:underline"
							onClick={() => onOpenAttempt(item.answerId, item.userMail)}
							type="button"
						>
							<Highlighted query={search} text={label} />
						</button>
					) : (
						<span>
							<Highlighted query={search} text={label} />
						</span>
					);

					return (
						<li
							className="border-t border-secondary-border py-2.5 text-sm first:border-t-0"
							key={item.answerId}
						>
							<span className="break-words">
								<Highlighted query={search} text={item.text} />
							</span>
							<span className="mt-1 flex flex-wrap gap-x-3 text-xs text-muted">
								{userName && item.userMail ? (
									<Tooltip>
										<TooltipTrigger asChild>{authorNode}</TooltipTrigger>
										<TooltipContent className="max-w-md whitespace-pre-wrap break-words">
											{item.userMail}
										</TooltipContent>
									</Tooltip>
								) : (
									authorNode
								)}
								<Date date={item.createdAt} />
							</span>
						</li>
					);
				})}
				{!items.length && <li className="text-sm text-muted">{t(`${base}.text-empty`)}</li>}
			</ul>
			{items.length > shown && (
				<Button
					className="self-start"
					onClick={() => setShown((prev) => prev + STEP)}
					size="sm"
					variant="outline"
				>
					{t(`${base}.more`, { n: items.length - shown })}
				</Button>
			)}
		</div>
	);
};
