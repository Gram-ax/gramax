import { type DirectoryInfoBasic, type ExtendedWindow, type FileInfoBasic, InitialDataKeys } from "./types";

export const findTreeItem = (tree: DirectoryInfoBasic, path: string): FileInfoBasic | DirectoryInfoBasic | null => {
	let current: FileInfoBasic | DirectoryInfoBasic = tree;
	for (const segment of path.split("/").filter(Boolean)) {
		const next = (current as DirectoryInfoBasic).children?.find((child) => child.name === segment);
		if (!next) return null;
		current = next;
	}
	return current;
};

export const isShippedFile = (path: string): boolean => {
	const tree = (window as ExtendedWindow)[InitialDataKeys.DIRECTORY];
	return !!tree && findTreeItem(tree, path)?.type === "file";
};
