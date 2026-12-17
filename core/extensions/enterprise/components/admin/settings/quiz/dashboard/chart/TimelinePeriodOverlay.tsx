import { cn } from "@core-ui/utils/cn";
import t from "@ext/localization/locale/translate";
import { useEffect, useRef, useState } from "react";
import type { VersionMarker } from "../../analytics/versionMarkers";
import { formatInt, formatLongDay, formatShortDay } from "../format";
import { type PlotLayout, plotBounds } from "./QuizPlot";

import { type ChartSeries, TIMELINE_HEIGHT } from "./useTimelinePlot";

interface TimelinePeriodOverlayProps {
	days: string[];
	series: ChartSeries[];
	markers: VersionMarker[];
	stacked: boolean;
	label: string;
	onRange?: (from: number, to: number) => void;
}

export const TimelinePeriodOverlay = ({
	days,
	series,
	markers,
	stacked,
	label,
	onRange,
	layout,
}: TimelinePeriodOverlayProps & { layout: PlotLayout }) => {
	const frame = useRef(0);
	const [rawHover, setHover] = useState<number | null>(null);
	const [rawBrush, setBrush] = useState<{ start: number; end: number } | null>(null);
	const count = days.length;
	const hover = rawHover !== null && rawHover < count ? rawHover : null;
	const brush = rawBrush && rawBrush.start < count && rawBrush.end < count ? rawBrush : null;
	const { margin, width, ends } = layout;
	const plotHeight = TIMELINE_HEIGHT - margin.top - margin.bottom;

	useEffect(() => () => cancelAnimationFrame(frame.current), []);

	const indexAt = (clientX: number, left: number) => {
		const index = ends.findIndex((end) => clientX - left <= end);
		return index === -1 ? count - 1 : index;
	};
	const xOf = (index: number) => {
		const { from, to } = plotBounds(layout, index);
		if (stacked || count === 1) return (from + to) / 2;
		return margin.left + (index * (width - margin.left - margin.right)) / (count - 1);
	};
	const onMove = (event: React.PointerEvent<SVGSVGElement>) => {
		const { clientX, currentTarget } = event;
		cancelAnimationFrame(frame.current);
		frame.current = requestAnimationFrame(() => {
			const next = indexAt(clientX, currentTarget.getBoundingClientRect().left);
			setHover(next);
			setBrush((prev) => (prev && prev.end !== next ? { ...prev, end: next } : prev));
		});
	};
	const onDown = (event: React.PointerEvent<SVGSVGElement>) => {
		if (!onRange || event.button !== 0) return;
		const start = indexAt(event.clientX, event.currentTarget.getBoundingClientRect().left);
		event.currentTarget.setPointerCapture(event.pointerId);
		setBrush({ start, end: start });
	};
	const onUp = (event: React.PointerEvent<SVGSVGElement>) => {
		if (!brush || !onRange) return;
		const end = indexAt(event.clientX, event.currentTarget.getBoundingClientRect().left);
		setBrush(null);
		onRange(Math.min(brush.start, end), Math.max(brush.start, end));
	};
	const onLeave = () => {
		cancelAnimationFrame(frame.current);
		setHover(null);
	};
	const onKeyDown = (event: React.KeyboardEvent<SVGSVGElement>) => {
		const last = count - 1;
		const jump = new Map([
			["ArrowLeft", Math.max(0, (hover ?? last + 1) - 1)],
			["ArrowRight", Math.min(last, (hover ?? -1) + 1)],
			["Home", 0],
			["End", last],
		]);
		const next = jump.get(event.key);
		if (next !== undefined) {
			event.preventDefault();
			setHover(next);
			setBrush((prev) => (prev ? { ...prev, end: next } : prev));
			return;
		}
		if (event.key === "Escape") return setBrush(null);
		if (event.key !== "Enter" || !onRange || hover === null) return;
		event.preventDefault();
		if (event.shiftKey) return setBrush(brush ? null : { start: hover, end: hover });
		const range = brush ?? { start: hover, end: hover };
		setBrush(null);
		onRange(Math.min(range.start, range.end), Math.max(range.start, range.end));
	};

	const brushFrom = brush ? plotBounds(layout, Math.min(brush.start, brush.end)).from : 0;
	const brushTo = brush ? plotBounds(layout, Math.max(brush.start, brush.end)).to : 0;
	const hoverX = hover === null ? 0 : xOf(hover);

	return (
		<>
			<svg
				aria-label={label}
				className={cn(
					"absolute inset-0 rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-primary-border",
					onRange && "cursor-crosshair select-none",
				)}
				height={TIMELINE_HEIGHT}
				onBlur={onLeave}
				onKeyDown={onKeyDown}
				onPointerCancel={() => setBrush(null)}
				onPointerDown={onDown}
				onPointerLeave={onLeave}
				onPointerMove={onMove}
				onPointerUp={onUp}
				role="application"
				// biome-ignore lint/a11y/noNoninteractiveTabindex: the chart supports keyboard range selection.
				tabIndex={0}
				width={width}
			>
				{markers.map((marker) => {
					const x = stacked ? plotBounds(layout, marker.index).from : xOf(marker.index);
					return (
						<g key={marker.number} pointerEvents="none">
							<line
								className="stroke-muted"
								strokeDasharray="3 3"
								x1={x}
								x2={x}
								y1={margin.top - 6}
								y2={TIMELINE_HEIGHT - margin.bottom}
							/>
							<text
								className="fill-current text-xs text-muted"
								textAnchor={x > width / 2 ? "end" : "start"}
								x={x}
								y={margin.top - 9}
							>
								{t("enterprise.admin.quiz.dashboard.chart.version-marker", {
									date: formatShortDay(days[marker.index]),
								})}
							</text>
						</g>
					);
				})}
				{brush && (
					<rect
						className="fill-primary-bg"
						height={plotHeight}
						opacity={0.7}
						pointerEvents="none"
						width={brushTo - brushFrom}
						x={brushFrom}
						y={margin.top}
					/>
				)}
				{hover !== null && (
					<line
						className="stroke-muted"
						pointerEvents="none"
						x1={hoverX}
						x2={hoverX}
						y1={margin.top}
						y2={TIMELINE_HEIGHT - margin.bottom}
					/>
				)}
			</svg>
			<div aria-live="polite" className="sr-only">
				{hover !== null &&
					[
						formatLongDay(days[hover]),
						...series.map((item) => `${item.name} ${formatInt(item.values[hover] ?? 0)}`),
					].join(", ")}
			</div>
			{hover !== null && (
				<div
					className="pointer-events-none absolute top-8 z-10 flex min-w-36 flex-col gap-1 rounded-md border border-secondary-border bg-secondary-bg p-2 text-xs shadow-soft-sm"
					style={hoverX > width / 2 ? { right: width - hoverX + 12 } : { left: hoverX + 12 }}
				>
					<span className="font-medium">{formatLongDay(days[hover])}</span>
					{series.map((item) => (
						<span className="flex items-center justify-between gap-3" key={item.key}>
							<span className="flex items-center gap-1.5">
								<span className="size-2 rounded-sm" style={{ backgroundColor: item.color }} />
								{item.name}
							</span>
							<span className="tabular-nums">{formatInt(item.values[hover] ?? 0)}</span>
						</span>
					))}
				</div>
			)}
		</>
	);
};
