import { cn } from "@core-ui/utils/cn";
import Card, { type ShapeStyle } from "../../kit/Card";
import Edge from "../../kit/Edge";
import Label from "../../kit/Label";
import { DIAGRAM_CLASS, KIT_STYLE } from "../../kit/style";
import Title from "../../kit/Title";
import { BOLD_WEIGHT, GROUP, MUTED_TEXT, NODE, PALETTE, TEXT_DY, TONES } from "../../kit/tokens";
import { dayKey } from "./calendar";
import { getEditLock } from "./editGanttTask";
import type { GanttModel, GanttStatus } from "./getGanttModel";
import {
	BAR_HEIGHT,
	type GanttLayout,
	HEADER_HEIGHT,
	LEGEND_SWATCH_SIZE,
	MILESTONE_RADIUS,
	milestoneDate,
	NAMES_WIDTH,
	TODAY_PILL_TOP,
} from "./layoutGantt";

// A planned task is a card, as a node of every other diagram; a colour says what has happened to a task.
const STATUS_CARD: Record<GanttStatus, ShapeStyle> = {
	done: { tone: "green" },
	active: { accent: true },
	crit: { tone: "red" },
	planned: {},
};

const STATUS_MARK: Record<GanttStatus, string> = {
	done: TONES.green.accent,
	active: PALETTE.accent,
	crit: TONES.red.accent,
	planned: MUTED_TEXT,
};

const BAR_RADIUS = NODE.radius / 2;
const SWATCH_RADIUS = 3;

const markRules = (Object.keys(STATUS_MARK) as GanttStatus[])
	.map((status) => `.gx-gantt-mark-${status}{fill:${STATUS_MARK[status]}}`)
	.join("");

// Every text, line and bar is the kit's; the Gantt adds only what a plan has and other diagrams do not.
const STYLE = `.gx-gantt .gx-gantt-section{letter-spacing:.04em}
.gx-gantt text.gx-gantt-tick-strong{fill:${NODE.text};font-weight:${BOLD_WEIGHT}}
.gx-gantt-excluded{fill:${GROUP.fill}}
.gx-gantt-legend-mark{fill:${MUTED_TEXT}}
.gx-gantt-today{stroke:${PALETTE.danger}}
${markRules}
${KIT_STYLE}`;

const HEADER_TICK_Y = 32;
const EDGE_HANDLE_WIDTH = 8;

// A short bar keeps two thirds of itself for the move.
const edgeWidth = (barWidth: number) => Math.min(EDGE_HANDLE_WIDTH, barWidth / 3);
const HEADER_MONTH_Y = 12;

const Diamond = ({ x, y, size, className }: { x: number; y: number; size: number; className: string }) => (
	<rect
		className={className}
		height={size}
		rx={2}
		transform={`rotate(45 ${x} ${y})`}
		width={size}
		x={x - size / 2}
		y={y - size / 2}
	/>
);

const GanttSvg = ({ layout, model }: { layout: GanttLayout; model: GanttModel }) => {
	const { width, height, chart, title } = layout;
	const headerTop = chart.top - HEADER_HEIGHT;
	const { legend } = layout;

	return (
		<svg
			aria-label={title?.fullText}
			className={`gx-gantt ${DIAGRAM_CLASS}`}
			data-gantt=""
			data-gantt-day={layout.dayWidth}
			data-gantt-excluded={model.excludedDays.join(" ")}
			data-gx-diagram="gantt"
			role="img"
			viewBox={`0 0 ${width} ${height}`}
			width="100%"
			xmlns="http://www.w3.org/2000/svg"
		>
			<style>{STYLE}</style>
			{title && <Title fullText={title.fullText} text={title.text} x={0} y={title.y} />}
			{layout.excluded.map((day) => (
				<rect
					className="gx-gantt-excluded"
					height={chart.bottom - chart.top}
					key={day.x}
					width={day.width}
					x={day.x}
					y={chart.top}
				/>
			))}
			{layout.gridLines.map((lineX) => (
				<line className="gx-grid" key={lineX} x1={lineX} x2={lineX} y1={chart.top} y2={chart.bottom} />
			))}
			{layout.months.map((month) => (
				<text className="gx-text-group" dy={TEXT_DY} key={month.x} x={month.x} y={headerTop + HEADER_MONTH_Y}>
					{month.text}
				</text>
			))}
			{layout.ticks.map((tick) => (
				<text
					className={cn("gx-text-scale", tick.strong && "gx-gantt-tick-strong")}
					dy={TEXT_DY}
					key={tick.x}
					textAnchor={layout.scale === "day" ? "middle" : "start"}
					x={layout.scale === "day" ? tick.x + tick.width / 2 : tick.x + 3}
					y={headerTop + HEADER_TICK_Y}
				>
					{tick.text}
				</text>
			))}
			<line className="gx-frame" x1={0} x2={width} y1={chart.top} y2={chart.top} />
			<line className="gx-frame" x1={NAMES_WIDTH} x2={NAMES_WIDTH} y1={headerTop} y2={chart.bottom} />
			{layout.sections.map((section) => (
				<text className="gx-text-group gx-gantt-section" dy={TEXT_DY} key={section.y} x={0} y={section.y}>
					{section.isTruncated && <title>{section.fullText}</title>}
					{section.text}
				</text>
			))}
			{layout.today && (
				<g>
					<line
						className="gx-gantt-today gx-thick"
						x1={layout.today.x}
						x2={layout.today.x}
						y1={headerTop + TODAY_PILL_TOP + layout.today.height}
						y2={chart.bottom}
					/>
					<Label
						danger
						height={layout.today.height}
						lines={[layout.today.text]}
						width={layout.today.width}
						x={layout.today.pillX - layout.today.width / 2}
						y={headerTop + TODAY_PILL_TOP}
					/>
				</g>
			)}
			{layout.arrows.map((points) => (
				<Edge key={points.join(" ")} points={points} />
			))}
			{layout.rows.map((row, index) => {
				const task = model.tasks[index];
				const shownStart = task.milestone ? milestoneDate(task) : task.start;
				return (
					<g key={row.y}>
						<text className="gx-text-node" dy={TEXT_DY} x={0} y={row.y}>
							{row.name !== row.fullName && <title>{row.fullName}</title>}
							{row.name}
						</text>
						<g
							data-gantt-end={dayKey(task.milestone ? shownStart : task.shownEnd)}
							data-gantt-end-kind={task.source.end}
							data-gantt-end-lock={getEditLock(task, "end")}
							data-gantt-milestone={task.milestone ? "" : undefined}
							data-gantt-move-lock={getEditLock(task, "move")}
							data-gantt-start={dayKey(shownStart)}
							data-gantt-task={index}
						>
							{row.bar && (
								<Card
									className={`gx-gantt-bar-${row.status}`}
									height={BAR_HEIGHT}
									radius={BAR_RADIUS}
									width={row.bar.width}
									x={row.bar.x}
									y={row.y - BAR_HEIGHT / 2}
									{...STATUS_CARD[row.status]}
								/>
							)}
							{row.milestone && (
								<Diamond
									className={`gx-gantt-mark-${row.status}`}
									size={MILESTONE_RADIUS * 2 - 1}
									x={row.milestone.x}
									y={row.y}
								/>
							)}
							<text
								className={cn(
									"gx-text-label",
									row.label.inside && row.status === "active" && "gx-on-accent",
								)}
								dy={TEXT_DY}
								textAnchor={row.label.anchor}
								x={row.label.x}
								y={row.y}
							>
								{row.label.text}
							</text>
							{row.bar && (
								<rect
									data-gantt-edge=""
									fill="transparent"
									height={BAR_HEIGHT}
									width={edgeWidth(row.bar.width)}
									x={row.bar.x + row.bar.width - edgeWidth(row.bar.width) / 2}
									y={row.y - BAR_HEIGHT / 2}
								/>
							)}
						</g>
					</g>
				);
			})}
			{legend.items.map((item) => (
				<g key={item.key}>
					{item.key === "milestone" ? (
						<Diamond
							className="gx-gantt-legend-mark"
							size={LEGEND_SWATCH_SIZE - 2}
							x={item.swatchX + LEGEND_SWATCH_SIZE / 2}
							y={legend.y}
						/>
					) : (
						<Card
							height={LEGEND_SWATCH_SIZE}
							radius={SWATCH_RADIUS}
							width={LEGEND_SWATCH_SIZE}
							x={item.swatchX}
							y={legend.y - LEGEND_SWATCH_SIZE / 2}
							{...STATUS_CARD[item.key]}
						/>
					)}
					<text className="gx-text-label" dy={TEXT_DY} x={item.textX} y={legend.y}>
						{item.text}
					</text>
				</g>
			))}
		</svg>
	);
};

export default GanttSvg;
