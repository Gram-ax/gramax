import { useResourceCatalogs } from "@ext/enterprise/components/admin/settings/resources/hooks/useResourceCatalogs";
import { toCatalogRow } from "@ext/enterprise/components/admin/settings/resources/model/CatalogRow";
import {
	catalogColumn,
	catalogColumnId,
} from "@ext/enterprise/components/admin/settings/resources/model/catalogColumn";
import { DeleteSelectedButton } from "@ext/enterprise/components/admin/ui-kit/DeleteSelectedButton";
import { SettingsSection } from "@ext/enterprise/components/admin/ui-kit/SettingsSection";
import { SelectableTable } from "@ext/enterprise/components/admin/ui-kit/table/SelectableTable";
import { useRowSelectionWithData } from "@ext/enterprise/components/admin/ui-kit/table/useRowSelection";
import t from "@ext/localization/locale/translate";
import { SettingsEmptyState } from "@ext/settings/components/shared";
import { Counter } from "@ui-kit/Counter";
import { useCallback, useMemo } from "react";
import type { WorkspaceSettings } from "../../types/WorkspaceComponent";
import { RepositoryToolbarAddBtn } from "./components/RepositoriesToolbarAddBtn";

type Repository = {
	id: string;
};

const getRepoRowId = (row: Repository) => row.id;

interface WorkspaceRepositoriesProps {
	localSettings: WorkspaceSettings;
	setLocalSettings: React.Dispatch<React.SetStateAction<WorkspaceSettings>>;
	selectResources: string[];
}

export function WorkspaceRepositories({
	localSettings,
	setLocalSettings,
	selectResources,
}: WorkspaceRepositoriesProps) {
	const tableData = useMemo(
		() => localSettings.git.source.repos?.map((repository) => ({ id: repository })) ?? [],
		[localSettings],
	);

	const handleDeleteSelectedRepos = useCallback(
		(rows: Repository[]) => {
			const selectedRepositoryIds = rows.map((row) => row.id);
			setLocalSettings((prev) => ({
				...prev,
				git: {
					...prev.git,
					source: {
						...prev.git.source,
						repos: (prev.git.source.repos ?? []).filter((repo) => !selectedRepositoryIds.includes(repo)),
					},
				},
			}));
		},
		[setLocalSettings],
	);

	const { rowSelection, setRowSelection, selectedRows } = useRowSelectionWithData(tableData, getRepoRowId);

	const catalogs = useResourceCatalogs();

	const columns = useMemo(
		() => [catalogColumn<Repository>({ getRow: (row) => toCatalogRow(row.id, catalogs.get(row.id)) })],
		[catalogs],
	);

	const handleAddRepos = useCallback(
		(repositories: string[]) => {
			setLocalSettings((prev) => ({
				...prev,
				git: {
					...prev.git,
					source: {
						...prev.git.source,
						repos: [...(prev.git.source.repos ?? []), ...repositories],
					},
				},
			}));
		},
		[setLocalSettings],
	);

	return (
		<SettingsSection
			count={
				<Counter className="font-medium" size="sm" variant="text">
					{localSettings.git.source.repos?.length ?? 0}
				</Counter>
			}
			description={t("enterprise.admin.workspace.repositories.description")}
			title={t("enterprise.admin.workspace.repositories.title")}
		>
			<SelectableTable<Repository>
				columns={columns}
				data={tableData}
				getRowId={getRepoRowId}
				onRowSelectionChange={setRowSelection}
				renderEmptyState={(searchQuery) => (
					<SettingsEmptyState
						className="min-h-0 py-8"
						description={
							searchQuery
								? t("settings-empty.search-by-name", { query: searchQuery })
								: t("settings-empty.workspace-repos.description")
						}
						icon={searchQuery ? "search-x" : "git-branch"}
						opticalCenter={false}
						size="sm"
						title={t(searchQuery ? "settings-empty.search.title" : "settings-empty.workspace-repos.title")}
					/>
				)}
				rowSelection={rowSelection}
				searchColumnId={catalogColumnId}
				searchPlaceholder={t("enterprise.admin.resources.find")}
				toolbarActions={
					<>
						<DeleteSelectedButton
							count={selectedRows.length}
							onClick={() => handleDeleteSelectedRepos(selectedRows)}
						/>
						<RepositoryToolbarAddBtn
							catalogs={catalogs}
							disable={selectResources.length === 0}
							existingRepositories={localSettings.git.source.repos ?? []}
							key="add-repository"
							onAdd={handleAddRepos}
							repositories={selectResources}
						/>
					</>
				}
			/>
		</SettingsSection>
	);
}
