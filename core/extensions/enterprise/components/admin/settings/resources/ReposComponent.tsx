import { useAdminHeader } from "@ext/enterprise/components/admin/hooks/useAdminHeader";
import { BulkRepoCard } from "@ext/enterprise/components/admin/settings/resources/BulkRepoCard";
import { useReposViewModel } from "@ext/enterprise/components/admin/settings/resources/hooks/useReposViewModel";
import { RepoCard } from "@ext/enterprise/components/admin/settings/resources/RepoCard";
import { AddButton } from "@ext/enterprise/components/admin/ui-kit/AddButton";
import { SectionCounter } from "@ext/enterprise/components/admin/ui-kit/Counter";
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

const ReposComponent = () => {
	const { card, data, form, aggregate, applyChanges } = useReposViewModel();

	useAdminHeader({
		title: (
			<>
				{getAdminPageTitle(Page.RESOURCES)}
				{!data.isLoading && !form.tabError && <SectionCounter>{data.rows.length}</SectionCounter>}
			</>
		),
		titleClassName: "items-baseline",
	});

	if (form.tabError) return <TabErrorBlock code={form.tabError} onRetry={form.retry} />;

	return (
		<div className="h-full">
			<SelectableTable
				className="flex flex-col h-full"
				columns={data.columns}
				data={data.rows}
				getRowId={data.getId}
				isLoading={data.isLoading}
				onRowClick={card.single.openWith}
				onRowSelectionChange={data.setRowSelection}
				renderEmptyState={(searchQuery) => (
					<SettingsEmptyState
						action={
							searchQuery
								? undefined
								: { label: t("settings-empty.repos.action"), onClick: () => card.single.openWith(null) }
						}
						description={
							searchQuery
								? t("settings-empty.search-by-name", { query: searchQuery })
								: t("settings-empty.repos.description")
						}
						icon={searchQuery ? "search-x" : "git-branch"}
						title={t(searchQuery ? "settings-empty.search.title" : "settings-empty.repos.title")}
					/>
				)}
				rowSelection={data.rowSelection}
				searchColumnId={data.searchColumnId}
				searchPlaceholder={t("enterprise.admin.resources.find")}
				toolbarActions={
					<>
						<SelectionDropdown isLoading={data.delete.isDeleting} selectedCount={data.selected.length}>
							<EditDropdownItem onSelect={card.bulk.openSelected} />
							<WithTooltip
								tooltip={
									data.selectedHasBase
										? t("enterprise.admin.resources.errors.base-not-deletable")
										: undefined
								}
							>
								<BulkDeleteDropdownItem
									disabled={data.selectedHasBase}
									onConfirm={() => void data.delete.confirm()}
									selectedCount={data.selected.length}
								/>
							</WithTooltip>
						</SelectionDropdown>
						<AddButton onClick={() => card.single.openWith(null)} />
					</>
				}
			/>

			{card.bulk.data && (
				<BulkRepoCard
					aggregate={aggregate}
					key={card.bulk.session}
					onApply={applyChanges}
					onClose={card.bulk.close}
					open={card.bulk.isOpen}
					repos={card.bulk.data}
					showEnterpriseElements={true}
				/>
			)}

			<RepoCard
				aggregate={aggregate}
				key={card.single.session}
				onApply={applyChanges}
				onClose={card.single.close}
				open={card.single.isOpen}
				repo={card.single.data}
				repoCandidates={data.candidates}
				showEnterpriseElements={true}
			/>
		</div>
	);
};

export default ReposComponent;
