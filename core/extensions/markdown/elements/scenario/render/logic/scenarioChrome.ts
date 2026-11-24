import type { MouseEvent } from "react";

/**
 * Marks the parts of a scenario that are not its text: the path and the map. A press there keeps the selection where
 * it is: the browser would put it into the text nearby, a hidden step in the editor, and the editor would open it.
 * Search skips their text, which the index does not have.
 */
export const scenarioChrome = {
	"data-scenario-chrome": "",
	"data-search-ignore": "",
	onMouseDown: (event: MouseEvent) => event.preventDefault(),
};

/**
 * In the editor a press on the path or the map would put the cursor into the text under it, a hidden step, and the
 * scenario would open that step instead of the one clicked; the editor leaves such events to the scenario.
 */
export const isScenarioChromeEvent = (event: Event): boolean =>
	event.target instanceof Element &&
	!!event.target.closest("[data-scenario-chrome]") &&
	!event.type.startsWith("drag") &&
	event.type !== "drop";
