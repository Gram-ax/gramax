import { GRAMAX_DIRECTORY, MERGE_REQUEST_DIRECTORY_PATH, OPEN_MERGE_REQUEST_PATH } from "@app/config/const";
import { type CatalogSettingsFiles, isCatalogSettingsFile } from "@core/FileStructue/Catalog/catalogSettingsFiles";
import { CATALOG_VIEWS_DIRECTORY } from "@ext/catalog/views/models/consts";
import t from "@ext/localization/locale/translate";
import type { DiffResource, ServiceFileGroupKind } from "@ext/VersionControl/model/Diff";
import { FileStatus } from "@ext/Watchers/model/FileStatus";

type ServiceFileGroup = {
	title: string;
	kind: ServiceFileGroupKind;
	includes: (path: string, anyLogo: boolean) => boolean;
	/** The file the group's row stands for when it changed; otherwise the first changed file does. */
	main: string;
};

const CATALOG_VIEWS_PATH = `${GRAMAX_DIRECTORY}/${CATALOG_VIEWS_DIRECTORY}/`;

const pathOf = (resource: DiffResource) => resource.filePath.path || resource.filePath.oldPath;

const toGroupRow = (group: ServiceFileGroup, files: DiffResource[]): DiffResource => {
	const mainIndex = Math.max(
		files.findIndex((file) => pathOf(file) === group.main),
		0,
	);
	const owned = files.filter((_, index) => index !== mainIndex);

	return {
		...files[mainIndex],
		title: group.title,
		serviceGroup: group.kind,
		resources: owned.map((file) => ({ ...file, title: pathOf(file) })),
	};
};

/** The service files the change list shows as one row each: what a settings window writes, and the merge request. */
const serviceFileGroups = (settingsFiles: CatalogSettingsFiles): ServiceFileGroup[] => {
	return [
		{
			title: t("forms.catalog-edit-props.name"),
			kind: "catalog-settings",
			includes: (path, anyLogo) =>
				isCatalogSettingsFile(path, settingsFiles, anyLogo) || path.startsWith(CATALOG_VIEWS_PATH),
			main: settingsFiles.docRootPath,
		},
		{
			title: t("git.merge-requests.name"),
			kind: "merge-request",
			includes: (path) => path.startsWith(`${MERGE_REQUEST_DIRECTORY_PATH.value}/`),
			main: OPEN_MERGE_REQUEST_PATH.value,
		},
	];
};

/** Puts the files one settings window writes under one row named after it, as an article holds its images. */
const groupServiceFiles = (resources: DiffResource[], settingsFiles: CatalogSettingsFiles): DiffResource[] => {
	const groups = serviceFileGroups(settingsFiles);
	const groupOf = (resource: DiffResource) =>
		groups.find((group) => group.includes(pathOf(resource), resource.status === FileStatus.delete));
	const rows = groups.flatMap((group) => {
		const files = resources.filter((resource) => groupOf(resource) === group);
		return files.length ? [toGroupRow(group, files)] : [];
	});

	return [...resources.filter((resource) => !groupOf(resource)), ...rows];
};

/**
 * A commit's changed files as the history card names them: each group once, where its first file stood.
 * The props of each commit are not read, so any `logo.*` next to the doc-root counts as a logo.
 */
export const groupServiceChangedFiles = <T extends { path: string; title?: string }>(
	files: T[],
	settingsFiles: CatalogSettingsFiles,
): T[] => {
	const groups = serviceFileGroups(settingsFiles);
	const named = new Set<ServiceFileGroup>();

	return files.flatMap((file) => {
		const group = groups.find((candidate) => candidate.includes(file.path, true));
		if (!group) return [file];
		if (named.has(group)) return [];
		named.add(group);
		return [{ ...file, title: group.title }];
	});
};

export default groupServiceFiles;
