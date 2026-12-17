import { cn } from "@core-ui/utils/cn";
import t from "@ext/localization/locale/translate";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@ui-kit/Table";
import { DashboardSection } from "../DashboardSection";
import { formatDayRange, formatInt, formatPercent } from "../format";
import type { TestDashboardModel } from "./useTestDashboard";

interface WeeksTableProps {
	weeks: TestDashboardModel["weeks"];
	totals: TestDashboardModel["kpis"];
	selected: string | null;
	onToggle: (from: string) => void;
}

const base = "enterprise.admin.quiz.dashboard.test.weeks";

const NUMERIC = "whitespace-nowrap text-right tabular-nums";

export const WeeksTable = ({ weeks, totals, selected, onToggle }: WeeksTableProps) => (
	<DashboardSection title={t(`${base}.title`)}>
		<div className="overflow-hidden rounded-lg border">
			<Table className="table-fixed text-sm" containerClassName="overflow-auto rounded-none border-0">
				<TableHeader className="[box-shadow:0_1px_0_0_hsl(var(--border))] [&_tr]:border-0">
					<TableRow className="hover:bg-transparent">
						<TableHead className="h-10 whitespace-nowrap px-3 text-xs leading-4">
							{t(`${base}.week`)}
						</TableHead>
						<TableHead className={cn(NUMERIC, "h-10 w-32 px-3 text-xs leading-4")}>
							{t(`${base}.participants`)}
						</TableHead>
						<TableHead className={cn(NUMERIC, "h-10 w-28 px-3 text-xs leading-4")}>
							{t(`${base}.attempts`)}
						</TableHead>
						<TableHead className={cn(NUMERIC, "h-10 w-44 px-3 text-xs leading-4")}>
							{t(`${base}.avg-score`)}
						</TableHead>
						<TableHead className={cn(NUMERIC, "h-10 w-24 px-3 text-xs leading-4")}>
							{t(`${base}.pass-rate`)}
						</TableHead>
					</TableRow>
				</TableHeader>
				<TableBody>
					{weeks
						.filter((week) => week.attempts > 0)
						.map((week) => {
							const isSelected = selected === week.from;
							return (
								<TableRow
									className={cn(
										"h-10 cursor-pointer [&>*]:border-b [&>*]:border-secondary-border",
										isSelected && "bg-primary-bg",
									)}
									key={week.from}
									onClick={() => onToggle(week.from)}
								>
									<TableCell className="whitespace-nowrap px-3 py-2">
										<button
											aria-pressed={isSelected}
											className="text-left text-sm outline-none focus-visible:ring-2 focus-visible:ring-primary-border"
											type="button"
										>
											{formatDayRange(week.from, week.to)}
										</button>
									</TableCell>
									<TableCell className={cn(NUMERIC, "px-3 py-2")}>
										{formatInt(week.participants)}
									</TableCell>
									<TableCell className={cn(NUMERIC, "px-3 py-2")}>
										{formatInt(week.attempts)}
									</TableCell>
									<TableCell className={cn(NUMERIC, "px-3 py-2")}>
										{formatPercent(week.avg)}
									</TableCell>
									<TableCell className={cn(NUMERIC, "px-3 py-2")}>
										{formatPercent(week.passRate)}
									</TableCell>
								</TableRow>
							);
						})}
					<TableRow className="h-10 font-semibold">
						<TableCell className="px-3 py-2">{t(`${base}.total`)}</TableCell>
						<TableCell className={cn(NUMERIC, "px-3 py-2")}>{formatInt(totals.participants)}</TableCell>
						<TableCell className={cn(NUMERIC, "px-3 py-2")}>{formatInt(totals.attempts)}</TableCell>
						<TableCell className={cn(NUMERIC, "px-3 py-2")}>{formatPercent(totals.avgScore)}</TableCell>
						<TableCell className={cn(NUMERIC, "px-3 py-2")}>{formatPercent(totals.passRate)}</TableCell>
					</TableRow>
				</TableBody>
			</Table>
		</div>
	</DashboardSection>
);
