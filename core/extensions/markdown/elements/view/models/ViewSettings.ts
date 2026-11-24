import type { PropertyValue } from "@ext/properties/models";
import { Display, getGroupbyMode } from "@ext/properties/models/display";

/** What the filter/sort/group/select/display controls of a view produce, wherever the view is rendered. */
export interface ViewSettings {
	defs: PropertyValue[];
	orderby: PropertyValue[];
	groupby: string[];
	select: string[];
	display: Display;
}

export const DEFAULT_VIEW_SETTINGS: ViewSettings = {
	defs: [],
	orderby: [],
	groupby: [],
	select: [],
	display: Display.List,
};

/** A board and a Gantt lay out one grouping — columns, sections — so switching to them drops every extra one. */
export const getDisplayPatch = (settings: ViewSettings, display: Display): Partial<ViewSettings> => {
	if (getGroupbyMode(display) === "single" && settings.groupby.length > 1)
		return { display, groupby: [settings.groupby[0]] };
	return { display };
};
