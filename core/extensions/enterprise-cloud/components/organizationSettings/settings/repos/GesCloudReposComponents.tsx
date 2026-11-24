import { useCreateCatalog } from "@ext/catalog/actions/logic/useCreateCatalog";
import { BulkRepoCard } from "@ext/enterprise/components/admin/settings/resources/BulkRepoCard";
import { useReposViewModel } from "@ext/enterprise/components/admin/settings/resources/hooks/useReposViewModel";
import { RepoCard } from "@ext/enterprise/components/admin/settings/resources/RepoCard";
import { AddButton } from "@ext/enterprise/components/admin/ui-kit/AddButton";
import { BigCounter } from "@ext/enterprise/components/admin/ui-kit/Counter";
import { Spinner } from "@ext/enterprise/components/admin/ui-kit/Spinner";
import { TabErrorBlock } from "@ext/enterprise/components/admin/ui-kit/TabErrorBlock";
import { SelectableTable } from "@ext/enterprise/components/admin/ui-kit/table/SelectableTable";
import {
	BulkDeleteDropdownItem,
	EditDropdownItem,
	SelectionDropdown,
} from "@ext/enterprise/components/admin/ui-kit/table/SelectionDropdown";
import { WithTooltip } from "@ext/enterprise/components/admin/ui-kit/WithTooltip";
import { OrganizationSettingsEmptyState } from "@ext/enterprise-cloud/components/organizationSettings/components/OrganizationSettingsEmptyState";
import { StickyHeader } from "@ext/enterprise-cloud/components/organizationSettings/components/StickyHeader";
import { GesCloudWsSettingsProvider } from "@ext/enterprise-cloud/components/organizationSettings/contexts/GesCloudWsSettingsProvider";
import t from "@ext/localization/locale/translate";
import { useEffect, useState } from "react";

const GesCloudReposContent = () => {
	const createCatalog = useCreateCatalog();
	const { card, data, form, aggregate, applyChanges } = useReposViewModel();
	const isLoading = form.isLoading || data.isLoading;
	const [isLoaded, setIsLoaded] = useState(false);
	const isInitialLoading = isLoading && !isLoaded;

	useEffect(() => {
		if (!isLoading) setIsLoaded(true);
	}, [isLoading]);

	const isEmpty = !isLoading && data.rows.length === 0;
	const title = (
		<>
			{t("enterprise-cloud.org-settings.pages.repos")}
			{isInitialLoading ? (
				<Spinner className="self-center" size="small" />
			) : (
				!form.tabError && !isEmpty && <BigCounter>{data.rows.length}</BigCounter>
			)}
		</>
	);

	if (form.tabError)
		return (
			<>
				<StickyHeader title={title} />
				<TabErrorBlock code={form.tabError} onRetry={form.retry} />
			</>
		);

	return (
		<>
			<StickyHeader title={title} />
			<div className="flex flex-1 flex-col">
				{isInitialLoading ? null : isEmpty ? (
					<OrganizationSettingsEmptyState
						action={{
							label: t("enterprise-cloud.org-settings.repos.add"),
							onClick: createCatalog,
						}}
						description={t("enterprise-cloud.org-settings.repos.empty-state.description")}
						icon="git-branch"
						title={t("enterprise-cloud.org-settings.repos.empty-state.title")}
					/>
				) : (
					<SelectableTable
						className="flex flex-1 flex-col"
						columns={data.columns}
						data={data.rows}
						getRowId={data.getId}
						isLoading={isLoading}
						onRowClick={card.single.openWith}
						onRowSelectionChange={data.setRowSelection}
						renderEmptyState={(searchQuery) => (
							<OrganizationSettingsEmptyState
								description={t("enterprise-cloud.org-settings.repos.empty-search.description", {
									query: searchQuery,
								})}
								icon="search-x"
								title={t("enterprise-cloud.org-settings.repos.empty-search.title")}
							/>
						)}
						rowSelection={data.rowSelection}
						searchColumnId={data.searchColumnId}
						searchPlaceholder={t("enterprise.admin.resources.find")}
						toolbarActions={
							<>
								<SelectionDropdown
									isLoading={data.delete.isDeleting}
									selectedCount={data.selected.length}
								>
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
								<AddButton onClick={createCatalog} />
							</>
						}
					/>
				)}

				{card.bulk.data && (
					<BulkRepoCard
						aggregate={aggregate}
						key={card.bulk.session}
						onApply={applyChanges}
						onClose={card.bulk.close}
						open={card.bulk.isOpen}
						repos={card.bulk.data}
						showEnterpriseElements={false}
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
					showEnterpriseElements={false}
				/>
			</div>
		</>
	);
};

const GesCloudReposComponent = () => (
	<GesCloudWsSettingsProvider>
		<GesCloudReposContent />
	</GesCloudWsSettingsProvider>
);

export default GesCloudReposComponent;
