import { cn } from "@core-ui/utils/cn";
import t from "@ext/localization/locale/translate";
import { ResizableCornerIcon } from "@ui-kit/Resizable";
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui-kit/Tooltip";
import {
	type ComponentPropsWithoutRef,
	type CSSProperties,
	type DragEvent,
	forwardRef,
	type RefObject,
	useCallback,
	useContext,
	useLayoutEffect,
	useMemo,
	useRef,
} from "react";
import { Resizable } from "react-resizable";
import { widgetId } from "../dnd/ids";
import { useHomeItemDrag } from "../dnd/useHomeItemDrag";
import { useHomeGroup } from "../HomeGroupContext";
import { revealIfRequested } from "../scroll/scrollHomeToWidget";
import { HomeScrollContext } from "../scroll/useHomeScroll";
import { useHomepageLayoutStore } from "../store/homepageLayoutStore";
import type { HomeItem, HomeWidget } from "../utils/homeLayoutTypes";
import { formatSize } from "../utils/widgetSizes";
import { TextBlockEditorProvider } from "./content/TextBlockEditorContext";
import SharedWidgetBadge from "./SharedWidgetBadge";
import WidgetToolbar from "./toolbar/WidgetToolbar";
import { useWidgetResize } from "./useWidgetResize";
import { useWidgetValidation } from "./useWidgetValidation";
import WidgetContent from "./WidgetContent";
import { stopDragStart, type WidgetContentEdit } from "./widgetEdit";
import { getWidgetLabel } from "./widgetRegistry";

interface DraggableWidgetProps {
	widget: HomeWidget;
	place: CSSProperties;
	isDrawn: (item: HomeItem) => boolean;
}

const preventNativeDrag = (event: DragEvent) => event.preventDefault();

interface ResizeHandleProps {
	widget: HomeWidget;
	nodeRef: RefObject<HTMLElement>;
	isDrawn: (item: HomeItem) => boolean;
}

const ResizeCorner = forwardRef<HTMLButtonElement, ComponentPropsWithoutRef<"button">>((props, ref) => (
	<Tooltip>
		<TooltipTrigger asChild>
			<button
				{...props}
				aria-label={t("widget-resize-tip")}
				className="absolute right-0 bottom-0 z-[1] size-8 touch-none"
				onKeyDown={stopDragStart}
				onPointerDown={stopDragStart}
				ref={ref}
				style={{ cursor: "nwse-resize" }}
				type="button"
			>
				<ResizableCornerIcon className="absolute right-px bottom-px" />
			</button>
		</TooltipTrigger>
		<TooltipContent>{t("widget-resize-tip")}</TooltipContent>
	</Tooltip>
));

const ResizeHandle = ({ widget, nodeRef, isDrawn }: ResizeHandleProps) => {
	const { preview, handleVersion, onResizeStart, onResize, onResizeStop, cancelResize } = useWidgetResize({
		widget,
		nodeRef,
		isDrawn,
	});
	return (
		<>
			<Resizable
				handle={(_axis, ref) => (
					<ResizeCorner
						onPointerCancel={cancelResize}
						onTouchCancel={cancelResize}
						ref={ref as RefObject<HTMLButtonElement>}
					/>
				)}
				height={nodeRef.current?.offsetHeight ?? 0}
				key={handleVersion}
				minConstraints={[-Infinity, -Infinity]}
				onResize={onResize}
				onResizeStart={onResizeStart}
				onResizeStop={onResizeStop}
				width={nodeRef.current?.offsetWidth ?? 0}
			>
				<div className="contents" />
			</Resizable>
			{preview && (
				<div className="pointer-events-none absolute right-3 bottom-3 z-[2] rounded-md bg-inverse-primary-bg px-2.5 py-1 text-xs font-medium text-inverse-primary-fg">
					{formatSize(preview.size)}
				</div>
			)}
		</>
	);
};

const useWidgetEdit = (widget: HomeWidget): WidgetContentEdit => {
	const selected = useHomepageLayoutStore((state) => state.selectedWidget?.id === widget.id);
	const updateWidget = useHomepageLayoutStore((state) => state.updateWidget);
	const update = useCallback(
		(update: Parameters<WidgetContentEdit["update"]>[0]) => updateWidget(widget.id, update),
		[updateWidget, widget.id],
	);
	const beginWidgetEdit = useHomepageLayoutStore((state) => state.beginWidgetEdit);
	const endWidgetEdit = useHomepageLayoutStore((state) => state.endWidgetEdit);
	useLayoutEffect(() => {
		if (!selected) return;
		beginWidgetEdit(widget.id);
		return () => endWidgetEdit(widget.id);
	}, [selected, widget.id, beginWidgetEdit, endWidgetEdit]);
	const error = useWidgetValidation(widget);
	return useMemo(() => ({ selected, error, update }), [selected, error, update]);
};

const useRevealWhenAdded = (id: string) => {
	const homeScroll = useContext(HomeScrollContext);
	useLayoutEffect(() => {
		if (homeScroll) revealIfRequested(homeScroll.container, id);
	}, [homeScroll, id]);
};

/** The same node in and out of edit mode, so an iframe inside the widget survives the switch. */
const DraggableWidget = ({ widget, place, isDrawn }: DraggableWidgetProps) => {
	const { editMode = false } = useHomeGroup();
	const nodeRef = useRef<HTMLElement | null>(null);
	const selectWidget = useHomepageLayoutStore((state) => state.selectWidget);
	const widgetEdit = useWidgetEdit(widget);
	const isShared = widget.shared === true;
	const edit = isShared ? undefined : widgetEdit;
	const canDrag = editMode && !(widget.widget === "content" && edit?.selected);
	const { attributes, listeners, setNodeRef, isDragging } = useHomeItemDrag(widgetId(widget.id), {
		disabled: !canDrag,
	});
	const setRefs = useCallback(
		(node: HTMLElement | null) => {
			nodeRef.current = node;
			setNodeRef(node);
		},
		[setNodeRef],
	);
	useRevealWhenAdded(widget.id);

	return (
		<TextBlockEditorProvider>
			<article
				aria-label={getWidgetLabel(widget)}
				className={cn(
					"relative rounded-xl",
					canDrag && "touch-none cursor-grab",
					editMode && edit?.selected && "ring-2 ring-accent",
					editMode && edit?.error && "ring-2 ring-status-error",
				)}
				data-widget-id={widget.id}
				ref={setRefs}
				style={{ ...place, opacity: isDragging ? 0.35 : 1 }}
				{...(canDrag
					? {
							...attributes,
							...listeners,
							onDragStartCapture: preventNativeDrag,
						}
					: {})}
				{...(editMode && !isShared ? { onClick: () => selectWidget(widget.id) } : {})}
			>
				<div className="h-full">
					<WidgetContent edit={editMode ? edit : undefined} widget={widget} />
				</div>
				{editMode && isShared && <SharedWidgetBadge />}
				{editMode && !isShared && <ResizeHandle isDrawn={isDrawn} nodeRef={nodeRef} widget={widget} />}
			</article>
			{editMode && edit?.selected && !isDragging && (
				<WidgetToolbar anchorRef={nodeRef} update={edit.update} widget={widget} />
			)}
		</TextBlockEditorProvider>
	);
};

export default DraggableWidget;
