import t from "@ext/localization/locale/translate";
import { CHART_COLORS } from "@ui-kit/Chart/colors";
import { Slider, SliderRange, SliderThumb, SliderTrack } from "@ui-kit/Slider";
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui-kit/Tooltip";
import type { ScoreBucket } from "../../analytics/series";
import { type PlotLayout, plotBounds } from "../chart/QuizPlot";
import { formatInt, formatPercent } from "../format";

const base = "enterprise.admin.quiz.dashboard.test.histogram";

export const countScores = (bucket: ScoreBucket) => bucket.passed + bucket.failed + bucket.neutral;

interface ScoreThresholdProps {
	threshold: number;
	max: number;
	disabled: boolean;
	onThreshold: (threshold: number) => void;
}

export function ScoreThreshold({ threshold, max, disabled, onThreshold }: ScoreThresholdProps) {
	return (
		<div className="flex items-center gap-3 text-sm">
			<span className="shrink-0">{t(`${base}.threshold`)}</span>
			<Slider
				className="min-w-24 flex-1"
				disabled={disabled}
				max={Math.max(1, max)}
				min={1}
				onValueChange={(value) => onThreshold(value[0])}
				step={1}
				value={[threshold]}
			>
				<SliderTrack>
					<SliderRange />
				</SliderTrack>
				<SliderThumb />
			</Slider>
			<output className="shrink-0 font-semibold tabular-nums">
				{t(`${base}.threshold-value`, {
					n: threshold,
					total: max,
					p: formatPercent(threshold / Math.max(1, max)),
				})}
			</output>
		</div>
	);
}

interface ScoreBucketFiltersProps {
	histogram: ScoreBucket[];
	threshold: number;
	max: number;
	selected: number | null;
	onToggle: (score: number) => void;
	layout: PlotLayout;
}

export function ScoreBucketFilters({ histogram, threshold, max, selected, onToggle, layout }: ScoreBucketFiltersProps) {
	const { margin, ends } = layout;
	const thresholdIndex = histogram.findIndex((bucket) => bucket.score >= threshold);
	const thresholdX = thresholdIndex === -1 ? ends[ends.length - 1] : plotBounds(layout, thresholdIndex).from;

	return (
		<>
			{histogram.map((bucket, index) => {
				const count = countScores(bucket);
				const { from, to } = plotBounds(layout, index);
				return (
					<Tooltip key={bucket.score}>
						<TooltipTrigger asChild>
							<button
								aria-label={t(`${base}.column`, { score: bucket.score, count })}
								aria-pressed={selected === bucket.score}
								className="absolute rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-primary-border"
								onClick={() => count > 0 && onToggle(bucket.score)}
								style={{
									left: from,
									width: to - from,
									top: margin.top,
									bottom: margin.bottom,
									cursor: count ? "pointer" : "default",
								}}
								tabIndex={count > 0 ? 0 : -1}
								type="button"
							/>
						</TooltipTrigger>
						<TooltipContent>
							<div className="flex flex-col gap-0.5">
								<span className="font-medium">
									{t(`${base}.tip-title`, { score: bucket.score, total: max })}
								</span>
								<span>
									{t(`${base}.tip-counts`, {
										passed: bucket.passed,
										failed: bucket.failed,
									})}
									{bucket.neutral > 0 && ` · ${t(`${base}.tip-neutral`, { n: bucket.neutral })}`}
								</span>
								{count > 0 && <span className="text-muted">{t(`${base}.tip-hint`)}</span>}
							</div>
						</TooltipContent>
					</Tooltip>
				);
			})}
			<div
				className="pointer-events-none absolute border-l border-dashed border-current"
				style={{ left: thresholdX, top: margin.top - 6, bottom: margin.bottom }}
			>
				<span
					className="absolute bottom-full whitespace-nowrap text-xs font-semibold"
					style={thresholdX > layout.width / 2 ? { right: 5 } : { left: 5 }}
				>
					{t(`${base}.threshold-mark`, { n: threshold })}
				</span>
			</div>
		</>
	);
}

export function ScoreTotals({ histogram }: { histogram: ScoreBucket[] }) {
	const passedCount = histogram.reduce((sum, bucket) => sum + bucket.passed, 0);
	const failedCount = histogram.reduce((sum, bucket) => sum + bucket.failed, 0);
	return (
		<div className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
			<span className="flex items-center gap-2">
				<span className="size-3 rounded-sm" style={{ backgroundColor: CHART_COLORS.green }} />
				{t(`${base}.passed`, { n: formatInt(passedCount) })}
			</span>
			<span className="flex items-center gap-2">
				<span className="size-3 rounded-sm" style={{ backgroundColor: CHART_COLORS.red }} />
				{t(`${base}.failed`, { n: formatInt(failedCount) })}
			</span>
		</div>
	);
}
