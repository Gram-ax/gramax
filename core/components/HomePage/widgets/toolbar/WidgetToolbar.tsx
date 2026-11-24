import { cn } from "@core-ui/utils/cn";
import t from "@ext/localization/locale/translate";
import type { WidgetLayoutItem } from "@ext/workspace/WorkspaceConfig";
import { GlassToolbar, GlassToolbarButton, GlassToolbarIcon, GlassToolbarSeparator } from "@ui-kit/GlassToolbar";
import { Popover, PopoverAnchor, PopoverContent } from "@ui-kit/Popover";
import type { RefObject } from "react";
import { useHomepageLayoutStore } from "../../store/homepageLayoutStore";
import ContentActions from "../content/ContentActions";
import { isInContentEditorMenu } from "../content/isInContentEditorMenu";
import { isInWidgetPopover, stopDragStart, type WidgetContentEdit, widgetPopoverProps } from "../widgetEdit";
import HtmlActions from "./HtmlActions";

interface WidgetActionsProps {
	widget: WidgetLayoutItem;
	update: WidgetContentEdit["update"];
}

const WidgetActions = ({ widget, update }: WidgetActionsProps) => {
	switch (widget.widget) {
		case "html":
			return <HtmlActions html={widget.props.html} update={(props) => update({ widget: "html", props })} />;
		case "content":
			return <ContentActions />;
	}
};

const DeleteAction = ({ widgetId }: { widgetId: string }) => {
	const removeWidget = useHomepageLayoutStore((state) => state.removeWidget);
	const label = t("widget-delete");
	return (
		<GlassToolbarButton aria-label={label} onClick={() => removeWidget(widgetId)} tooltipText={label}>
			<GlassToolbarIcon icon="trash" />
		</GlassToolbarButton>
	);
};

interface WidgetToolbarProps extends WidgetActionsProps {
	anchorRef: RefObject<HTMLElement>;
}

const contentPopover = {
	align: "end",
	className: "max-w-[calc(100vw-2rem)]",
	toolbarClassName: "min-w-0 max-w-full",
	popoverProps: widgetPopoverProps,
	isMenuTarget: isInContentEditorMenu,
} as const;
const defaultPopover = {
	align: "end",
	className: undefined,
	toolbarClassName: undefined,
	popoverProps: {},
	isMenuTarget: () => false,
} as const;

/** Hangs over the selected card; a click past the card and its toolbar, or Esc, deselects the widget. */
const WidgetToolbar = ({ widget, update, anchorRef }: WidgetToolbarProps) => {
	const deselectWidget = useHomepageLayoutStore((state) => state.deselectWidget);
	const popover = widget.widget === "content" ? contentPopover : defaultPopover;

	return (
		<Popover onOpenChange={(open) => !open && deselectWidget()} open>
			<PopoverAnchor virtualRef={anchorRef} />
			<PopoverContent
				align={popover.align}
				className={cn("w-auto overflow-visible border-none bg-transparent p-0 !shadow-none", popover.className)}
				{...popover.popoverProps}
				onCloseAutoFocus={(event) => event.preventDefault()}
				onInteractOutside={(event) => {
					const inWidget = event.target instanceof Node && anchorRef.current?.contains(event.target);
					if (inWidget || popover.isMenuTarget(event.target) || isInWidgetPopover(event.target))
						event.preventDefault();
				}}
				onKeyDown={stopDragStart}
				onOpenAutoFocus={(event) => event.preventDefault()}
				onPointerDown={stopDragStart}
				side="top"
				sideOffset={8}
			>
				<GlassToolbar className={popover.toolbarClassName}>
					<WidgetActions update={update} widget={widget} />
					<GlassToolbarSeparator variant="inline" />
					<DeleteAction widgetId={widget.id} />
				</GlassToolbar>
			</PopoverContent>
		</Popover>
	);
};

export default WidgetToolbar;
