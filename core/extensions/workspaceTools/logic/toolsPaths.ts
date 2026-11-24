import { CATEGORY_ROOT_FILENAME } from "@app/config/const";
import { GROUP_FOLDER } from "../model/constants";
import type { ToolsType } from "../model/types";

export type ToolsFile = { type: ToolsType; id: string; parentId: string | null; isFolder: boolean };

const TYPES = Object.keys(GROUP_FOLDER) as ToolsType[];

export const typeOfGroup = (folder: string): ToolsType | undefined =>
	TYPES.find((type) => GROUP_FOLDER[type] === folder);

export const parseToolsFile = (repoPath: string): ToolsFile | null => {
	const segments = repoPath.split("/");
	const type = typeOfGroup(segments[0]);
	const file = segments[segments.length - 1];
	if (!type || !file.endsWith(".md")) return null;

	const isFolder = file === CATEGORY_ROOT_FILENAME;
	const idAt = isFolder ? segments.length - 2 : segments.length - 1;
	if (idAt < 1) return null;

	return {
		type,
		id: isFolder ? segments[idAt] : file.slice(0, -".md".length),
		parentId: idAt > 1 ? segments[idAt - 1] : null,
		isFolder,
	};
};
