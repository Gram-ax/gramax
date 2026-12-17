import { useSettingsWriteLock } from "@ext/enterprise/components/admin/contexts/ConfigStorageStatusContext";
import { useAdminHeader } from "@ext/enterprise/components/admin/hooks/useAdminHeader";
import { PluginsEmptyState } from "@ext/enterprise/components/admin/settings/plugins/PluginPage/components/PluginsEmptyState";
import type { PluginTableRow } from "@ext/enterprise/components/admin/settings/plugins/PluginPage/PluginsTableConfig";
import { Button } from "@ext/enterprise/components/admin/ui-kit/Button";
import { DeleteSelectedButton } from "@ext/enterprise/components/admin/ui-kit/DeleteSelectedButton";
import { Spinner } from "@ext/enterprise/components/admin/ui-kit/Spinner";
import { TabErrorBlock } from "@ext/enterprise/components/admin/ui-kit/TabErrorBlock";
import { SelectableTable } from "@ext/enterprise/components/admin/ui-kit/table/SelectableTable";
import { WithTooltip } from "@ext/enterprise/components/admin/ui-kit/WithTooltip";
import { Page } from "@ext/enterprise/types/Page";
import { getAdminPageTitle } from "@ext/enterprise/utils/getAdminPageTitle";
import t from "@ext/localization/locale/translate";
import { Icon } from "@ui-kit/Icon";
import { Input } from "@ui-kit/Input";
import { usePluginsViewModel } from "./usePluginsViewModel";

const getPluginRowId = (row: PluginTableRow) => row.id;

const PluginsComponent = () => {
	const {
		columns,
		tableData,
		hasPlugins,
		fileInputRef,
		triggerFileSelect,
		handleFolderSelect,
		handleDeleteSelected,
		rowSelection,
		setRowSelection,
		selectedPlugins,
		isInitialLoading,
		isRefreshing,
		tabError,
		retry,
	} = usePluginsViewModel();

	const isContentUnavailable = isInitialLoading || Boolean(tabError);
	const { locked, hint } = useSettingsWriteLock();

	useAdminHeader({
		title: (
			<>
				{getAdminPageTitle(Page.PLUGINS)} <Spinner show={isRefreshing} size="small" />
			</>
		),
		compactAction: isContentUnavailable
			? undefined
			: { icon: "plus", label: t("plugins.list.add-button"), onClick: triggerFileSelect, disabled: locked },
		actions: isContentUnavailable ? undefined : (
			<WithTooltip tooltip={hint}>
				<Button disabled={locked} onClick={triggerFileSelect}>
					<Icon icon="plus" size="md" />
					{t("plugins.list.add-button")}
				</Button>
			</WithTooltip>
		),
	});

	if (tabError) return <TabErrorBlock code={tabError} onRetry={retry} />;

	return (
		<div>
			<Input
				ref={fileInputRef}
				type="file"
				{...{ webkitdirectory: "", directory: "" }}
				multiple
				onChange={handleFolderSelect}
				style={{ display: "none" }}
				variant="plain"
			/>

			{hasPlugins || isInitialLoading ? (
				<SelectableTable<PluginTableRow>
					columns={columns}
					data={tableData}
					getRowId={getPluginRowId}
					isLoading={isInitialLoading}
					onRowSelectionChange={setRowSelection}
					rowSelection={rowSelection}
					searchColumnId="name"
					searchPlaceholder={t("enterprise.admin.plugins.find")}
					toolbarActions={
						<WithTooltip tooltip={hint}>
							<DeleteSelectedButton
								count={selectedPlugins.length}
								disabled={locked}
								onClick={() => handleDeleteSelected(selectedPlugins)}
							/>
						</WithTooltip>
					}
				/>
			) : (
				<PluginsEmptyState onUploadClick={triggerFileSelect} />
			)}
		</div>
	);
};

export default PluginsComponent;
