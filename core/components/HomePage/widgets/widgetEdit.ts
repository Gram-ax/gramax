import type { SyntheticEvent } from "react";
import type { WidgetPropsUpdate } from "../utils/widgetMutations";
import type { WidgetError } from "./validation";

/** What a card gets in edit mode. */
export interface WidgetEdit<Props> {
	selected: boolean;
	error: WidgetError;
	update: (props: Partial<Props>) => void;
}

// the widget itself is the drag handle: its pointer and key events must not reach it from the controls on top
export const stopDragStart = (event: SyntheticEvent) => event.stopPropagation();

// A popover a card opens is portalled out of the card, so the toolbar would take a click in it for a click past the widget.
export const widgetPopoverProps = { "data-widget-popover": true };

export const isInWidgetPopover = (target: EventTarget) =>
	target instanceof Element && target.closest("[data-widget-popover]") !== null;

/** Each update crossing the renderer boundary carries its widget kind. */
export type WidgetContentEdit = Omit<WidgetEdit<never>, "update"> & {
	update: (update: WidgetPropsUpdate) => void;
};
