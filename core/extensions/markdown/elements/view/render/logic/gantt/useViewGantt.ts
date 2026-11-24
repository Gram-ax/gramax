import { useRouter } from "@core/Api/useRouter";
import t from "@ext/localization/locale/translate";
import { addDays } from "@ext/markdown/elements/diagrams/diagrams/mermaid/gantt/calendar";
import layoutGantt, {
	type GanttLayout,
	NAMES_WIDTH,
} from "@ext/markdown/elements/diagrams/diagrams/mermaid/gantt/layoutGantt";
import { getGanttText } from "@ext/markdown/elements/diagrams/diagrams/mermaid/gantt/renderGanttSvg";
import useGanttDrag, {
	type GanttEditHandler,
	type GanttLockHint,
} from "@ext/markdown/elements/diagrams/diagrams/mermaid/gantt/useGanttDrag";
import buildViewGantt, {
	getViewGanttDropWrites,
	getViewGanttWrites,
	type ViewGanttDates,
} from "@ext/markdown/elements/view/render/logic/gantt/buildViewGantt";
import PropertyServiceProvider from "@ext/properties/components/PropertyService";
import getGroupTitle from "@ext/properties/logic/grouping/getGroupTitle";
import { type Property, PropertyTypes, type PropertyValue, type ViewRenderGroup } from "@ext/properties/models";
import { type DragEvent, useCallback, useMemo, useRef } from "react";

export const UNDATED_ARTICLE = "application/x-gramax-gantt-article";

type UpdateArticle = (articlePath: string, property: string, value: string) => void;

interface ViewGanttOptions {
	content: ViewRenderGroup[];
	select: string[];
	orderby: PropertyValue[];
	updateArticle?: UpdateArticle;
}

// The view keeps the start and end properties of a Gantt in `select`, the way a board keeps its columns in `groupby`.
const useGanttDates = (select: string[], properties: Map<string, Property> | undefined): ViewGanttDates | null =>
	useMemo(() => {
		const [start, end] = select ?? [];
		const isDate = (id?: string) => !!id && properties?.get(id)?.type === PropertyTypes.date;
		return isDate(start) && isDate(end) ? { start, end } : null;
	}, [select, properties]);

// A drag moves the drawn bars by hand; the chart of new data is drawn afresh, not patched over them.
let charts = 0;
const useChartKey = (layout: GanttLayout | null) => useMemo(() => (layout ? ++charts : 0), [layout]);

const useViewGantt = ({ content, select, orderby, updateArticle }: ViewGanttOptions) => {
	const properties = PropertyServiceProvider.value?.properties;
	const router = useRouter();
	const dates = useGanttDates(select, properties);
	const view = useMemo(
		() => dates && buildViewGantt(content, dates, orderby, (group) => getGroupTitle(group, properties)),
		[content, dates, orderby, properties],
	);
	const layout = useMemo(() => view && layoutGantt(view.model, getGanttText(), new Date()), [view]);
	const chartKey = useChartKey(layout);
	const hintRef = useRef<HTMLDivElement>(null);
	const chartRef = useRef<HTMLDivElement>(null);

	// A write is drawn once the view reads its data again; until then a second drag would start from the old dates.
	const writtenOn = useRef<GanttLayout | null>(null);
	const write = useCallback(
		(itemPath: string, writes: { property: string; value: string }[]) => {
			if (!writes.length || writtenOn.current === layout) return false;
			writtenOn.current = layout;
			for (const { property, value } of writes) updateArticle(itemPath, property, value);
			return true;
		},
		[updateArticle, layout],
	);

	const editTask: GanttEditHandler = useCallback(
		async (index, edit) =>
			write(
				view.dated[index].itemPath,
				getViewGanttWrites(view.model.tasks[index], view.dated[index], dates, edit),
			),
		[view, dates, write],
	);
	const openArticle = useCallback((index: number) => router.pushPath(view.dated[index].linkPath), [router, view]);
	const describeLock: GanttLockHint = useCallback(
		(_, property) => t("properties.view.gantt.one-date", { name: properties?.get(property)?.name ?? property }),
		[properties],
	);
	const onPointerDown = useGanttDrag(hintRef, updateArticle ? editTask : undefined, openArticle, describeLock);

	// The day under the pointer, from the drawn scale: the chart starts after the names column.
	const dayAt = useCallback(
		(clientX: number) => {
			const box = chartRef.current?.querySelector("svg")?.getBoundingClientRect();
			if (!box || !layout) return undefined;
			const x = ((clientX - box.left) * layout.width) / box.width;
			return x < NAMES_WIDTH ? undefined : addDays(layout.from, Math.floor((x - NAMES_WIDTH) / layout.dayWidth));
		},
		[layout],
	);

	const onDragOver = useCallback((event: DragEvent) => {
		if (!event.dataTransfer.types.includes(UNDATED_ARTICLE)) return;
		event.preventDefault();
		event.stopPropagation();
	}, []);

	const onDrop = useCallback(
		(event: DragEvent) => {
			const itemPath = event.dataTransfer.getData(UNDATED_ARTICLE);
			if (!itemPath) return;
			event.preventDefault();
			event.stopPropagation();
			const day = dayAt(event.clientX);
			if (day) write(itemPath, getViewGanttDropWrites(day, dates));
		},
		[dayAt, dates, write],
	);

	return {
		view,
		layout,
		chartKey,
		hintRef,
		chartRef,
		onPointerDown,
		drop: updateArticle ? { onDragOver, onDrop } : {},
	};
};

export default useViewGantt;
