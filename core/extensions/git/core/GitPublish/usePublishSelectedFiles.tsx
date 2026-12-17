import { conflictsWithPath } from "@ext/git/core/GitConflict/logic/conflictSiblingPath";
import type { DiffTree } from "@ext/git/core/GitDiffItemCreator/RevisionDiffPresenter";
import { isSelectableEntry } from "@ext/git/core/GitPublish/logic/isSelectableEntry";
import { FileStatus } from "@ext/Watchers/model/FileStatus";
import { useCallback, useMemo, useState } from "react";

export type UsePublishSelectedFilesProps = {
	diffTree: DiffTree;
	conflictPaths?: Iterable<string>;
};

export type UsePublishSelectedFiles = {
	selectedFiles: Set<string>;
	isSelectedAll: boolean;

	selectFile: (file: string, select: boolean, oldPath?: string) => void;
	selectAll: (select: boolean) => void;

	isSelected: (pathNew: string, pathOld?: string) => boolean;

	resetSelection: () => void;
};

/** The files under a settings row: they are published with the row and only with it. */
const ownedFiles = (data: DiffTree["data"], ownerPath: string) =>
	data.flatMap((entry) => {
		if (entry.type !== "resource" || entry.ownerPath !== ownerPath) return [];
		return entry.overview.status === FileStatus.rename
			? [entry.filepath.new, entry.filepath.old]
			: [entry.filepath.new];
	});

const collectFilesFromTree = (diffTree: DiffTree): Map<string, string[]> => {
	const paths = new Map<string, string[]>();
	const data = diffTree?.data ?? [];
	for (const item of data) {
		if (item.type === "node" || !isSelectableEntry(item)) continue;
		const resources =
			item.type === "item"
				? item.resources.flatMap(({ filePath, status }) =>
						status === FileStatus.rename ? [filePath.path, filePath.oldPath] : [filePath.path],
					)
				: ownedFiles(data, item.filepath.new);

		paths.set(item.filepath.new, resources);
		if (item.overview.status === FileStatus.rename) {
			paths.set(item.filepath.old, []);
		}
	}

	return paths;
};

/** A conflicted file blocks publishing while selected, so "all" leaves it out until the reader picks it. */
const conflictedFiles = (diffTree: DiffTree): Set<string> =>
	new Set(
		(diffTree?.data ?? []).flatMap((item) =>
			item.type !== "node" && item.overview.status === FileStatus.conflict ? [item.filepath.new] : [],
		),
	);

const usePublishSelectedFiles = ({
	diffTree,
	conflictPaths,
}: UsePublishSelectedFilesProps): UsePublishSelectedFiles => {
	const [selectedFiles, setSelectedFiles] = useState<string[]>([]);
	const [selectionMode, setSelectionMode] = useState<"auto" | "custom">("auto");

	const files = useMemo(() => collectFilesFromTree(diffTree), [diffTree]);

	const conflictPathsKey = conflictPaths ? Array.from(conflictPaths).sort().join("\0") : "";
	const conflicted = useMemo(() => {
		const paths = conflictedFiles(diffTree);
		if (conflictPathsKey) {
			for (const path of conflictPathsKey.split("\0")) paths.add(path);
		}
		return paths;
	}, [diffTree, conflictPathsKey]);

	const selectable = useMemo(
		() => Array.from(files.keys()).filter((path) => !conflictsWithPath(path, conflicted)),
		[files, conflicted],
	);

	const activeSelectedFiles = useMemo(
		() => (selectionMode === "auto" ? selectable : selectedFiles.filter((path) => files.has(path))),
		[selectionMode, selectable, selectedFiles, files],
	);

	const isSelectedAll = files.size > 0 && activeSelectedFiles.length === files.size;

	const selectFile = useCallback(
		(path: string, select: boolean, oldPath?: string) => {
			if (!files.has(path)) return;

			const next = [...activeSelectedFiles];
			if (select) {
				if (!next.includes(path)) next.push(path);
				if (oldPath && path !== oldPath && !next.includes(oldPath)) next.push(oldPath);
			} else {
				const pathIndex = next.indexOf(path);
				if (pathIndex !== -1) next.splice(pathIndex, 1);
				if (oldPath && path !== oldPath) {
					const oldIndex = next.indexOf(oldPath);
					if (oldIndex !== -1) next.splice(oldIndex, 1);
				}
			}

			setSelectionMode("custom");
			setSelectedFiles(next);
		},
		[activeSelectedFiles, files],
	);

	const resetSelection = useCallback(() => {
		setSelectedFiles([]);
		setSelectionMode("auto");
	}, []);

	const selectAll = useCallback(
		(select: boolean) => {
			setSelectionMode("custom");
			setSelectedFiles(select ? Array.from(files.keys()) : []);
		},
		[files],
	);

	const selectedFilesWithResources = useMemo(
		() => new Set([...activeSelectedFiles, ...activeSelectedFiles.flatMap((path) => files.get(path) ?? [])]),
		[activeSelectedFiles, files],
	);

	const isSelected = useCallback(
		(pathNew: string, pathOld?: string) =>
			selectedFilesWithResources.has(pathNew) || (!!pathOld && selectedFilesWithResources.has(pathOld)),
		[selectedFilesWithResources],
	);

	return {
		selectedFiles: selectedFilesWithResources,
		isSelectedAll,
		selectFile,
		selectAll,
		isSelected,
		resetSelection,
	};
};

export default usePublishSelectedFiles;
