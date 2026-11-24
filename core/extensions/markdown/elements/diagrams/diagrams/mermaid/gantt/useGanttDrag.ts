import t from "@ext/localization/locale/translate";
import { type PointerEvent as ReactPointerEvent, type RefObject, useCallback, useEffect, useRef } from "react";
import { addDays, addWorkdays, countWorkdays, daysBetween, lastDay } from "./calendar";
import type { GanttEdit, GanttEditKind } from "./editGanttTask";
import { formatGanttDay } from "./renderGanttSvg";

const DRAG_THRESHOLD = 3;
const HINT_OFFSET = { x: 12, y: -30 };

// Applies the edit to the code; false when the code stays as it was.
export type GanttEditHandler = (index: number, edit: GanttEdit) => Promise<boolean>;

interface Drag {
	index: number;
	kind: GanttEditKind;
	lock?: string;
	endKind: string;
	group: SVGGElement;
	bar?: SVGRectElement;
	edge?: SVGRectElement;
	barX: number;
	barWidth: number;
	originX: number;
	dayWidth: number;
	dayPixels: number;
	surface: DOMRect;
	skipped: ReadonlySet<string>;
	start: Date;
	end: Date;
	days: number;
	moved: boolean;
}

const parseDay = (key: string) => {
	const [year, month, day] = key.split("-").map(Number);
	return new Date(year, month - 1, day);
};

const startDrag = (event: ReactPointerEvent, surface: HTMLElement): Drag | null => {
	const target = event.target as Element;
	const group = target.closest<SVGGElement>("[data-gantt-task]");
	const svg = group?.ownerSVGElement;
	if (event.button !== 0 || !event.isPrimary || !svg) return null;

	const kind: GanttEditKind = target.closest("[data-gantt-edge]") ? "end" : "move";
	const isMilestone = group.dataset.ganttMilestone !== undefined;
	const bar = isMilestone ? undefined : group.querySelector<SVGRectElement>("rect:not([data-gantt-edge])");
	const dayWidth = Number(svg.dataset.ganttDay);
	return {
		index: Number(group.dataset.ganttTask),
		kind,
		lock: kind === "move" ? group.dataset.ganttMoveLock : group.dataset.ganttEndLock,
		endKind: group.dataset.ganttEndKind,
		group,
		bar,
		edge: group.querySelector<SVGRectElement>("[data-gantt-edge]"),
		barX: Number(bar?.getAttribute("x")),
		barWidth: Number(bar?.getAttribute("width")),
		originX: event.clientX,
		dayWidth,
		dayPixels: dayWidth * (svg.getBoundingClientRect().width / svg.viewBox.baseVal.width),
		surface: surface.getBoundingClientRect(),
		skipped: new Set((svg.dataset.ganttExcluded ?? "").split(" ").filter(Boolean)),
		start: parseDay(group.dataset.ganttStart),
		end: parseDay(group.dataset.ganttEnd),
		days: 0,
		moved: false,
	};
};

// Where the task would stand after the drop, the way the code edit and mermaid will put it.
const previewDates = (drag: Drag) => {
	if (!drag.bar) {
		const day = addDays(drag.start, drag.days);
		return { start: day, end: day };
	}
	if (drag.kind === "end") return { start: drag.start, end: addDays(drag.end, drag.days) };
	const start = addDays(drag.start, drag.days);
	if (drag.endKind === "until") return { start, end: drag.end };
	if (drag.endKind === "duration")
		return { start, end: addWorkdays(start, countWorkdays(drag.start, drag.end, drag.skipped), drag.skipped) };
	return { start, end: addDays(drag.end, drag.days) };
};

const datesHint = (start: Date, end: Date) =>
	+end <= +start ? formatGanttDay(start) : `${formatGanttDay(start)} – ${formatGanttDay(lastDay(end))}`;

// What a drag says over a bar whose dates it may not change; `lock` is what holds them.
export type GanttLockHint = (kind: GanttEditKind, lock: string) => string;

const lockHint: GanttLockHint = (kind, lock) =>
	t(kind === "move" ? "diagram.gantt.locked-start" : "diagram.gantt.locked-end", { name: lock });

const showDrag = (drag: Drag, start: Date, end: Date) => {
	const shift = daysBetween(drag.start, start) * drag.dayWidth;
	if (!drag.bar) return drag.group.setAttribute("transform", `translate(${shift} 0)`);

	// An `until` end stays where the other task starts, so only the start edge follows the pointer.
	if (drag.kind === "move" && drag.endKind === "until") {
		drag.bar.setAttribute("x", String(drag.barX + shift));
		drag.bar.setAttribute("width", String(Math.max(drag.barWidth - shift, 2)));
		return;
	}
	const stretch = (daysBetween(start, end) - daysBetween(drag.start, drag.end)) * drag.dayWidth;
	drag.group.setAttribute("transform", `translate(${shift} 0)`);
	drag.bar.setAttribute("width", String(Math.max(drag.barWidth + stretch, 2)));
	drag.edge?.setAttribute("transform", `translate(${stretch} 0)`);
};

const resetDrag = (drag: Drag) => {
	drag.group.removeAttribute("transform");
	drag.edge?.removeAttribute("transform");
	drag.bar?.setAttribute("x", String(drag.barX));
	drag.bar?.setAttribute("width", String(drag.barWidth));
};

// After a real move the click that ends the drag would select the diagram or open it full screen. A touch or a
// pen sends no click at all, so the guard lives only until the events of this release have run.
const swallowClickAfterDrag = () => {
	const swallow = (event: MouseEvent) => {
		event.preventDefault();
		event.stopPropagation();
	};
	window.addEventListener("click", swallow, { capture: true, once: true });
	setTimeout(() => window.removeEventListener("click", swallow, true), 0);
};

// A press on a bar either drags it, when there is `onEdit`, or ends as a click on it, when there is `onTaskClick`.
const useGanttDrag = (
	hint: RefObject<HTMLElement>,
	onEdit: GanttEditHandler | undefined,
	onTaskClick?: (index: number) => void,
	describeLock: GanttLockHint = lockHint,
) => {
	const listeners = useRef<AbortController>();
	useEffect(() => () => listeners.current?.abort(), []);

	const applyEdit = useCallback(
		async (drag: Drag) => {
			try {
				return await onEdit(drag.index, { kind: drag.kind, days: drag.days });
			} catch {
				return false;
			}
		},
		[onEdit],
	);

	return useCallback(
		(event: ReactPointerEvent<HTMLElement>) => {
			if ((!onEdit && !onTaskClick) || listeners.current) return;
			const drag = startDrag(event, event.currentTarget);
			if (!drag) return;

			const controller = new AbortController();
			listeners.current = controller;
			const { signal } = controller;
			let frame = 0;

			// Right of the pointer, or left of it when the hint would leave the diagram.
			const showHint = (clientX: number, clientY: number, text: string) => {
				if (!hint.current) return;
				hint.current.textContent = text;
				hint.current.hidden = false;
				const pointerX = clientX - drag.surface.left;
				const right = pointerX + HINT_OFFSET.x;
				const x =
					right + hint.current.offsetWidth > drag.surface.width
						? pointerX - HINT_OFFSET.x - hint.current.offsetWidth
						: right;
				hint.current.style.transform = `translate(${x}px, ${clientY - drag.surface.top + HINT_OFFSET.y}px)`;
			};

			const finish = () => {
				cancelAnimationFrame(frame);
				controller.abort();
				listeners.current = undefined;
				if (!hint.current) return;
				hint.current.hidden = true;
				hint.current.textContent = "";
			};

			const daysAt = (clientX: number) => {
				const rounded = Math.round((clientX - drag.originX) / drag.dayPixels);
				return drag.kind === "end" ? Math.max(rounded, 1 - daysBetween(drag.start, drag.end)) : rounded;
			};

			const onMove = (move: PointerEvent) => {
				if (move.pointerId !== event.pointerId) return;
				if (!drag.moved && Math.abs(move.clientX - drag.originX) < DRAG_THRESHOLD) return;
				drag.moved = true;
				if (!onEdit) return;

				const days = daysAt(move.clientX);
				cancelAnimationFrame(frame);
				frame = requestAnimationFrame(() => {
					if (drag.lock) return showHint(move.clientX, move.clientY, describeLock(drag.kind, drag.lock));
					drag.days = days;
					const { start, end } = previewDates(drag);
					showDrag(drag, start, end);
					showHint(move.clientX, move.clientY, datesHint(start, end));
				});
			};

			const onUp = async (up: PointerEvent) => {
				if (up.pointerId !== event.pointerId) return;
				finish();
				if (!drag.moved) return onTaskClick?.(drag.index);
				swallowClickAfterDrag();
				// The release may come before the frame that drew the last move.
				if (onEdit && !drag.lock) {
					drag.days = daysAt(up.clientX);
					const { start, end } = previewDates(drag);
					showDrag(drag, start, end);
				}
				if (drag.lock || !drag.days || !(await applyEdit(drag))) resetDrag(drag);
			};

			const onCancel = (cancel: PointerEvent) => {
				if (cancel.pointerId !== event.pointerId) return;
				finish();
				resetDrag(drag);
			};

			window.addEventListener("pointermove", onMove, { signal });
			window.addEventListener("pointerup", onUp, { signal });
			window.addEventListener("pointercancel", onCancel, { signal });
			// The editor drags the whole diagram node by its native drag; a bar being dragged must not start it.
			window.addEventListener("dragstart", (drag) => drag.preventDefault(), { capture: true, signal });
		},
		[hint, onEdit, onTaskClick, applyEdit, describeLock],
	);
};

export default useGanttDrag;
