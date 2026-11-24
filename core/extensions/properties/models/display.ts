export enum Display {
	List = "List",
	Table = "Table",
	Kanban = "Kanban",
	Gantt = "Gantt",
}

const DISPLAY_RULES: Record<Display, { groupbyMode: "single" | "multiple"; printDisplay: Display }> = {
	[Display.List]: { groupbyMode: "multiple", printDisplay: Display.List },
	[Display.Table]: { groupbyMode: "multiple", printDisplay: Display.List },
	[Display.Kanban]: { groupbyMode: "single", printDisplay: Display.List },
	[Display.Gantt]: { groupbyMode: "single", printDisplay: Display.Gantt },
};

export const getGroupbyMode = (display: Display) => DISPLAY_RULES[display]?.groupbyMode ?? "multiple";
export const getPrintDisplay = (display: Display) => DISPLAY_RULES[display]?.printDisplay ?? Display.List;

const EXPORT_DISPLAY: Record<Display, Display> = {
	[Display.List]: Display.List,
	[Display.Kanban]: Display.List,
	[Display.Table]: Display.Table,
	[Display.Gantt]: Display.List,
};

/** Word and PDF have one list renderer and one table renderer; the interactive displays collapse onto those two. */
export const getExportDisplay = (display: Display): Display => EXPORT_DISPLAY[display] ?? Display.List;
