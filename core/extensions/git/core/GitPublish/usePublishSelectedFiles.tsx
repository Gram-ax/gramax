import type { DiffTree } from "@ext/git/core/GitDiffItemCreator/RevisionDiffPresenter";
import { isSelectableEntry } from "@ext/git/core/GitPublish/logic/isSelectableEntry";
import { FileStatus } from "@ext/Watchers/model/FileStatus";
import { useCallback, useMemo, useState } from "react";

export type UsePublishSelectedFilesProps = {
	diffTree: DiffTree;
};

export type UsePublishSelectedFiles = {
	selectedFiles: Set<string>;
	isSelectedAll: boolean;

	selectFile: (file: string, select: boolean, oldPath?: string) => void;
	selectAll: (select: boolean) => void;

	isSelected: (pathNew: string, pathOld?: string) => boolean;

	resetSelection: () => void;
};

const collectFilesFromTree = (diffTree: DiffTree): Map<string, string[]> => {
	const paths = new Map<string, string[]>();
	for (const item of diffTree?.data ?? []) {
		if (item.type === "node" || !isSelectableEntry(item)) continue;
		const resources =
			item.type === "item"
				? item.resources.flatMap(({ filePath, status }) =>
						status === FileStatus.rename ? [filePath.path, filePath.oldPath] : [filePath.path],
					)
				: [];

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

const usePublishSelectedFiles = ({ diffTree }: UsePublishSelectedFilesProps): UsePublishSelectedFiles => {
	const [selectedFiles, setSelectedFiles] = useState<string[]>([]);

	const [isSelectedAll, setIsSelectedAll] = useState(true);

	const conflicted = useMemo(() => conflictedFiles(diffTree), [diffTree]);

	// biome-ignore lint/correctness/useExhaustiveDependencies: expected
	const files = useMemo(() => {
		const files = collectFilesFromTree(diffTree);
		if (isSelectedAll || !selectedFiles?.length)
			setSelectedFiles(Array.from(files.keys()).filter((path) => !conflicted.has(path)));
		return files;
	}, [diffTree]);

	const selectable = useMemo(
		() => Array.from(files.keys()).filter((path) => !conflicted.has(path)),
		[files, conflicted],
	);

	const selectFile = useCallback(
		(path: string, select: boolean, oldPath?: string) => {
			if (!files.has(path)) return;

			if (select) {
				selectedFiles.push(path);
				if (oldPath && path !== oldPath) selectedFiles.push(oldPath);
			} else {
				selectedFiles.splice(selectedFiles.indexOf(path), 1);
				if (oldPath && path !== oldPath) selectedFiles.splice(selectedFiles.indexOf(oldPath), 1);
			}

			setIsSelectedAll(
				selectable.every((file) => selectedFiles.includes(file)) &&
					!selectedFiles.some((file) => conflicted.has(file)),
			);
			setSelectedFiles([...selectedFiles]);
		},
		[selectedFiles, files, selectable, conflicted],
	);

	const resetSelection = useCallback(() => {
		setSelectedFiles([]);
		setIsSelectedAll(true);
	}, []);

	const selectAll = useCallback(
		(select: boolean) => {
			setIsSelectedAll(select);
			setSelectedFiles(select ? selectable : []);
		},
		[selectable],
	);

	const selectedFilesWithResources = useMemo(
		() => new Set([...selectedFiles, ...selectedFiles.flatMap((path) => files.get(path) ?? [])]),
		[selectedFiles, files],
	);

	const isSelected = useCallback(
		(pathNew: string, pathOld?: string) =>
			isSelectedAll
				? !conflicted.has(pathNew)
				: selectedFilesWithResources.has(pathNew) || (!!pathOld && selectedFilesWithResources.has(pathOld)),
		[selectedFilesWithResources, isSelectedAll, conflicted],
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
