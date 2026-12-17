import { useAdminHeader } from "@ext/enterprise/components/admin/hooks/useAdminHeader";
import { BulkUsersCard } from "@ext/enterprise/components/admin/settings/users/BulkUsersCard";
import { TypeFilterDropdown } from "@ext/enterprise/components/admin/settings/users/components/TypeFilterDropdown";
import { useUsersViewModel } from "@ext/enterprise/components/admin/settings/users/hooks/useUsersViewModel";
import { UserCard } from "@ext/enterprise/components/admin/settings/users/UserCard";
import { AddButton } from "@ext/enterprise/components/admin/ui-kit/AddButton";
import { EditSelectedButton } from "@ext/enterprise/components/admin/ui-kit/EditSelectedButton";
import { TabErrorBlock } from "@ext/enterprise/components/admin/ui-kit/TabErrorBlock";
import { SelectableTable } from "@ext/enterprise/components/admin/ui-kit/table/SelectableTable";
import {
	BulkDeleteDropdownItem,
	EditDropdownItem,
	SelectionDropdown,
} from "@ext/enterprise/components/admin/ui-kit/table/SelectionDropdown";
import { Page } from "@ext/enterprise/types/Page";
import { getAdminPageTitle } from "@ext/enterprise/utils/getAdminPageTitle";
import t from "@ext/localization/locale/translate";
import { SettingsEmptyState } from "@ext/settings/components/shared";

const UsersComponent = () => {
	const { aggregate, applyChanges, card, data, editorLimit, form, occupiedEditors } = useUsersViewModel();

	useAdminHeader({
		title: (
			<div className="flex gap-2 items-baseline">
				{getAdminPageTitle(Page.USERS)}
				{!form.isLoading && !form.tabError && (
					<span className="text-sm font-normal text-muted">
						{t("enterprise.admin.users.editors")}:{" "}
						{editorLimit.unlimited
							? `${occupiedEditors} ${t("enterprise.admin.license.unlimited")}`
							: `${occupiedEditors}/${editorLimit.count}`}
					</span>
				)}
			</div>
		),
		titleClassName: "items-baseline",
	});

	if (form.tabError) return <TabErrorBlock code={form.tabError} onRetry={form.retry} />;

	return (
		<div className="h-full flex flex-col gap-2">
			{data.ssoEnabled && !data.canAddUser && (
				<span className="text-sm text-muted">{t("enterprise.admin.users.use-search-for-sso")}</span>
			)}
			<SelectableTable
				className="flex flex-col min-h-0"
				columns={data.columns}
				data={data.rows}
				getRowId={data.getId}
				isLoading={form.isLoading || data.isLoading}
				onRowClick={(row) => !row.isGuest && card.single.openWith(row)}
				onRowSelectionChange={data.setSelection}
				onSearchChange={data.filter.query.set}
				renderEmptyState={(searchQuery) => (
					<SettingsEmptyState
						description={
							searchQuery
								? t("settings-empty.search-by-email", { query: searchQuery })
								: t("settings-empty.users.description")
						}
						icon={searchQuery ? "search-x" : "user"}
						title={t(searchQuery ? "settings-empty.search.title" : "settings-empty.users.title")}
					/>
				)}
				rowSelection={data.selection}
				searchPlaceholder={
					data.ssoEnabled ? t("enterprise.admin.users.find") : t("enterprise.admin.users.find-by-email")
				}
				toolbarActions={
					<>
						{data.ssoEnabled ? (
							<EditSelectedButton count={data.selected.length} onClick={card.bulk.openSelected} />
						) : (
							<SelectionDropdown isLoading={data.delete.isDeleting} selectedCount={data.selected.length}>
								<EditDropdownItem onSelect={card.bulk.openSelected} />
								<BulkDeleteDropdownItem
									onConfirm={() => void data.delete.confirm()}
									selectedCount={data.selected.length}
								/>
							</SelectionDropdown>
						)}
						{data.canAddUser && <AddButton onClick={() => card.single.openWith(null)} />}
					</>
				}
				toolbarLeftActions={
					<TypeFilterDropdown
						onSelectType={data.filter.type.set}
						selectedType={data.filter.type.selected}
						types={data.filterTypes}
					/>
				}
			/>

			<UserCard
				aggregate={aggregate}
				key={card.single.session}
				onApply={applyChanges}
				onClose={card.single.close}
				open={card.single.isOpen}
				user={card.single.data}
			/>

			{card.bulk.data && (
				<BulkUsersCard
					aggregate={aggregate}
					key={card.bulk.session}
					onApply={applyChanges}
					onClose={card.bulk.close}
					open={card.bulk.isOpen}
					users={card.bulk.data}
				/>
			)}
		</div>
	);
};

export default UsersComponent;
