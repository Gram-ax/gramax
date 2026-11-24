/** biome-ignore-all lint/complexity/noStaticOnlyClass: expected */
import { replaceConflictRegions } from "@ext/markdown/elements/gitConflict/logic/conflictMarkers";

export default class MergeConflictPicker {
	static pick(raw: string, pick: "top" | "bottom"): string {
		return replaceConflictRegions(raw, (region) => (pick === "top" ? region.topLines : region.bottomLines));
	}
}
