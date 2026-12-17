import { CATEGORY_ROOT_FILENAME, DOC_ROOT_FILENAMES, GRAMAX_DIRECTORY } from "@app/config/const";

const ARTICLE_EXTENSION = ".md";

const parentOf = (path: string) => path.slice(0, Math.max(path.lastIndexOf("/"), 0));
const nameOf = (path: string) => path.slice(path.lastIndexOf("/") + 1);
const isInside = (path: string, folder: string) => folder === "" || path.startsWith(`${folder}/`);

/**
 * The path in a copy of a site of a path in the catalog. A section stays a folder, the only one of the copy's root,
 * since the root of a catalog has no page of its own; an article lands in the root, and the page of a section
 * published as an article becomes an article named after the section. `null` for a file above the scope's folder that
 * an article links to: the copy has no place for it, and the link stays broken.
 */
export const siteCopyPath = (scopePath: string, path: string): string | null => {
	if (!scopePath || path === GRAMAX_DIRECTORY || isInside(path, GRAMAX_DIRECTORY)) return path;

	const root = parentOf(scopePath);
	if (path === scopePath && nameOf(path) === CATEGORY_ROOT_FILENAME) return `${nameOf(root)}${ARTICLE_EXTENSION}`;
	if (isInside(path, root)) return root ? path.slice(root.length + 1) : path;
	if ((DOC_ROOT_FILENAMES as readonly string[]).includes(nameOf(path))) return nameOf(path);
	return null;
};
