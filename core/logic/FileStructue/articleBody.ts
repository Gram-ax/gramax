import { CLOSE_DELIMITER, OPEN_DELIMITER } from "@core/FileStructue/backend/JsFileStructureBackend";
import { scanConflictRegions, sideText } from "@ext/markdown/elements/gitConflict/logic/conflictMarkers";
import matter from "gray-matter";

const PROPERTIES_ONLY = /^---[ \t]*\r?\n[\s\S]*?\n---[ \t]*(\r?\n|$)\s*$/;
const leadingPropertyConflict = (content: string): number => {
	const [region] = scanConflictRegions(content);
	if (region?.start !== 0) return 0;
	const sides = [sideText(region.topLines), sideText(region.bottomLines)];
	if (!sides.every((side) => !side.trim() || PROPERTIES_ONLY.test(side))) return 0;
	return content.startsWith("\n", region.end) ? region.end + 1 : region.end;
};

const articleBody = (content: string): string => {
	const wrapped = leadingPropertyConflict(content);
	if (wrapped) return content.slice(wrapped).trim();

	try {
		return matter(content, {}).content.trim();
	} catch {
		const open = OPEN_DELIMITER.exec(content);
		if (!open) return content.trim();
		const rest = content.slice(open[0].length);
		const close = CLOSE_DELIMITER.exec(rest);
		if (!close) return "";
		return rest.slice(close.index + close[0].length).trim();
	}
};

export default articleBody;
