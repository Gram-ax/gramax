import { replaceConflictRegions } from "@ext/markdown/elements/gitConflict/logic/conflictMarkers";
import { orientedSides } from "@ext/markdown/elements/gitConflict/logic/gitConflict";

/** The file as one side left it, with every marker block replaced by that side's text. */
const takeMarkerSide = (content: string, side: "mine" | "incoming"): string =>
	replaceConflictRegions(content, (region) => {
		const { mineLines, incomingLines } = orientedSides(region);
		return side === "mine" ? mineLines : incomingLines;
	});

export default takeMarkerSide;
