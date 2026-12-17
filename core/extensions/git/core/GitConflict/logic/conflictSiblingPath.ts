import { CATEGORY_ROOT_FILENAME } from "@app/config/const";

const MARKDOWN_EXT = ".md";
const CATEGORY_INDEX_SUFFIX = `/${CATEGORY_ROOT_FILENAME}`;

export const collidingSiblingPath = (path: string): string | null => {
	if (path.endsWith(CATEGORY_INDEX_SUFFIX)) {
		const folderPath = path.slice(0, -CATEGORY_INDEX_SUFFIX.length);
		return folderPath ? `${folderPath}${MARKDOWN_EXT}` : null;
	}
	if (!path.endsWith(MARKDOWN_EXT) || path === CATEGORY_ROOT_FILENAME) return null;
	const stem = path.slice(0, -MARKDOWN_EXT.length);
	if (!stem || stem.endsWith("/")) return null;
	return `${stem}${CATEGORY_INDEX_SUFFIX}`;
};

export const conflictsWithPath = (path: string, conflictedPaths: ReadonlySet<string>): boolean => {
	if (conflictedPaths.has(path)) return true;
	const sibling = collidingSiblingPath(path);
	return Boolean(sibling && conflictedPaths.has(sibling));
};
