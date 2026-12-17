import { useAdminHeader } from "@ext/enterprise/components/admin/hooks/useAdminHeader";
import { BulkGroupsCard } from "@ext/enterprise/components/admin/settings/groups/BulkGroupsCard";
import {
	ArchiveDropdownItem,
	RestoreDropdownItem,
} from "@ext/enterprise/components/admin/settings/groups/components/ArchiveDropdownItems";
import { GroupCard } from "@ext/enterprise/components/admin/settings/groups/GroupCard";
import { useGroupsViewModel } from "@ext/enterprise/components/admin/settings/groups/hooks/useGroupsViewModel";
import { TypeFilterDropdown } from "@ext/enterprise/components/admin/settings/users/components/TypeFilterDropdown";
import { AddButton } from "@ext/enterprise/components/admin/ui-kit/AddButton";
import { TabErrorBlock } from "@ext/enterprise/components/admin/ui-kit/TabErrorBlock";
import { SelectableTable } from "@ext/enterprise/components/admin/ui-kit/table/SelectableTable";
import {
	BulkDeleteDropdownItem,
	EditDropdownItem,
	SelectionDropdown,
} from "@ext/enterprise/components/admin/ui-kit/table/SelectionDropdown";
import { WithTooltip } from "@ext/enterprise/components/admin/ui-kit/WithTooltip";
import { Page } from "@ext/enterprise/types/Page";
import { getAdminPageTitle } from "@ext/enterprise/utils/getAdminPageTitle";
import t from "@ext/localization/locale/translate";
import { SettingsEmptyState } from "@ext/settings/components/shared";

const GroupsComponent = () => {
	const { aggregate, applyChanges, card, data, form } = useGroupsViewModel();

	useAdminHeader({
		title: getAdminPageTitle(Page.GROUPS),
		titleClassName: "items-baseline",
	});

	if (form.tabError) return <TabErrorBlock code={form.tabError} onRetry={form.retry} />;

	return (
		<div className="h-full flex flex-col gap-2">
			{data.ssoEnabled && (
				<span className="text-sm text-muted">{t("enterprise.admin.groups.use-search-for-sso")}</span>
			)}
			<SelectableTable
				className="flex flex-col min-h-0"
				columns={data.columns}
				data={data.rows}
				getRowId={data.getId}
				isLoading={form.isLoading || data.isLoading}
				onRowClick={card.single.openWith}
				onRowSelectionChange={data.setSelection}
				onSearchChange={data.filter.query.set}
				renderEmptyState={(searchQuery) => (
					<SettingsEmptyState
						action={
							searchQuery
								? undefined
								: {
										label: t("settings-empty.groups.action"),
										onClick: () => card.single.openWith(null),
									}
						}
						description={
							searchQuery
								? t("settings-empty.search-by-name", { query: searchQuery })
								: t("settings-empty.groups.description")
						}
						icon={searchQuery ? "search-x" : "users"}
						title={t(searchQuery ? "settings-empty.search.title" : "settings-empty.groups.title")}
					/>
				)}
				rowSelection={data.selection}
				searchPlaceholder={t("enterprise.admin.groups.find")}
				toolbarActions={
					<>
						<SelectionDropdown
							isLoading={data.delete.isDeleting || data.archive.isArchiving}
							selectedCount={data.selected.length}
						>
							{data.showsArchived ? (
								<RestoreDropdownItem onSelect={() => void data.archive.restoreSelected()} />
							) : (
								<>
									<EditDropdownItem onSelect={card.bulk.openSelected} />
									<WithTooltip tooltip={data.archive.disabledReason}>
										<ArchiveDropdownItem
											disabled={Boolean(data.archive.disabledReason)}
											onConfirm={() => void data.archive.archiveSelected()}
											selectedCount={data.selected.length}
										/>
									</WithTooltip>
								</>
							)}
							<WithTooltip
								tooltip={
									data.delete.disabled
										? t("enterprise.admin.groups.errors.delete-disabled")
										: undefined
								}
							>
								<BulkDeleteDropdownItem
									disabled={data.delete.disabled}
									onConfirm={() => void data.delete.confirm()}
									selectedCount={data.selected.length}
								/>
							</WithTooltip>
						</SelectionDropdown>
						<AddButton onClick={() => card.single.openWith(null)} />
					</>
				}
				toolbarLeftActions={
					<TypeFilterDropdown<"owner" | "archived">
						onSelectType={data.filter.type.set}
						selectedType={data.filter.type.selected}
						types={["owner", "archived"]}
					/>
				}
			/>

			<GroupCard
				aggregate={aggregate}
				group={card.single.data}
				key={card.single.session}
				onApply={applyChanges}
				onClose={card.single.close}
				open={card.single.isOpen}
			/>

			{card.bulk.data && (
				<BulkGroupsCard
					aggregate={aggregate}
					groups={card.bulk.data}
					key={card.bulk.session}
					onApply={applyChanges}
					onClose={card.bulk.close}
					open={card.bulk.isOpen}
				/>
			)}
		</div>
	);
};

export default GroupsComponent;
