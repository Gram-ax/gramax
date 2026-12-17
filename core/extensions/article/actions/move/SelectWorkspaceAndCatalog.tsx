import WorkspaceService from "@core-ui/ContextServices/Workspace";
import { RequestStatus, useApi } from "@core-ui/hooks/useApi";
import { useCatalogPropsStore } from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";
import t from "@ext/localization/locale/translate";
import type { CatalogSummary } from "@ext/workspace/UnintializedWorkspace";
import type { WorkspacePath } from "@ext/workspace/WorkspaceConfig";
import { DropdownMenuItem, DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger } from "@ui-kit/Dropdown";
import { Icon, type IconCode } from "@ui-kit/Icon";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import CatalogPickerSubContent, { type CatalogPickerItem, type CatalogPickerStatus } from "./CatalogPickerSubContent";

export type OnSelect = (result: SelectCatalogResult) => void;

interface SelectExistingCatalogResult extends CatalogSummary {
	type: "existing";
	workspacePath: WorkspacePath;
}

interface SelectCreateNewCatalogResult {
	type: "createNew";
	workspacePath: WorkspacePath;
}

export type SelectCatalogResult = SelectExistingCatalogResult | SelectCreateNewCatalogResult;

interface SelectTargetWorkspaceAndCatalogProps {
	onSelect: OnSelect;
	excludeCurrent?: boolean;
	onlyCurrent?: boolean;
	open?: boolean;
}

interface SelectCatalogProps {
	icon: IconCode;
	workspaceName: string;
	workspacePath: WorkspacePath;
	onSelect: OnSelect;
	asSingle?: boolean;
	open?: boolean;
}

const mapRequestStatus = (status: RequestStatus): CatalogPickerStatus => {
	if (status === RequestStatus.Ready) return "ready";
	if (status === RequestStatus.Error) return "error";
	return "loading";
};

const SelectCatalog = ({ icon, workspaceName, workspacePath, onSelect, asSingle, open }: SelectCatalogProps) => {
	const catalogName = useCatalogPropsStore((s) => s.data?.name);
	const [isNestedOpen, setIsNestedOpen] = useState(false);
	const prevOpenRef = useRef(false);

	const {
		call: fetchCatalogList,
		data,
		status,
		reset,
	} = useApi<{ catalogSummary: CatalogSummary[] }, CatalogPickerItem[]>({
		url: (api) => api.getWorkspaceCatalogList(workspacePath, true),
		onError: () => {
			reset();
		},
		map: (res) =>
			res.catalogSummary
				?.filter((c) => c.name !== catalogName)
				.map((c) => ({ name: c.name, title: c.title || c.name })) ?? [],
		opts: {
			consumeError: false,
		},
	});

	const isOpen = asSingle ? open : isNestedOpen;

	useEffect(() => {
		if (isOpen && !prevOpenRef.current && status !== RequestStatus.Ready && status !== RequestStatus.Loading) {
			void fetchCatalogList();
		}
		prevOpenRef.current = !!isOpen;
	}, [isOpen, status, fetchCatalogList]);

	const handleSelectCatalog = useCallback(
		(catalog: CatalogPickerItem) => {
			onSelect({ type: "existing", ...catalog, workspacePath });
		},
		[onSelect, workspacePath],
	);

	const handleCreateNew = useCallback(() => {
		onSelect({ type: "createNew", workspacePath });
	}, [onSelect, workspacePath]);

	const labels = useMemo(
		() => ({
			searchPlaceholder: t("search.placeholder"),
			createNew: t("article.move.create-new-catalog"),
			empty: t("article.move.no-catalogs"),
			noResults: t("list.no-results-found"),
			loading: t("loading"),
			error: t("error"),
		}),
		[],
	);

	const pickerContent = (
		<CatalogPickerSubContent
			catalogs={data ?? []}
			labels={labels}
			onCreateNew={handleCreateNew}
			onSelectCatalog={handleSelectCatalog}
			open={isOpen}
			status={mapRequestStatus(status)}
		/>
	);

	if (asSingle) {
		return pickerContent;
	}

	return (
		<DropdownMenuSub onOpenChange={setIsNestedOpen}>
			<DropdownMenuSubTrigger>
				<Icon icon={icon} />
				{workspaceName}
			</DropdownMenuSubTrigger>
			{pickerContent}
		</DropdownMenuSub>
	);
};

const SelectTargetWorkspaceAndCatalog = ({
	excludeCurrent = true,
	onlyCurrent = false,
	onSelect,
	open,
}: SelectTargetWorkspaceAndCatalogProps) => {
	const currentWorkspace = WorkspaceService.current();
	const allWorkspaces = WorkspaceService.workspaces();

	let workspaces =
		excludeCurrent && currentWorkspace
			? allWorkspaces.filter((w) => w.path !== currentWorkspace.path)
			: allWorkspaces;

	if (onlyCurrent) {
		workspaces = currentWorkspace ? [currentWorkspace] : [];
	}

	if (workspaces.length === 0) {
		return (
			<DropdownMenuSubContent>
				<DropdownMenuItem disabled>{t("catalog.move.no-workspaces")}</DropdownMenuItem>
			</DropdownMenuSubContent>
		);
	}

	if (workspaces.length === 1) {
		const workspace = workspaces[0];
		return (
			<SelectCatalog
				asSingle
				icon={(workspace.icon || "layers") as IconCode}
				onSelect={onSelect}
				open={open}
				workspaceName={workspace.name}
				workspacePath={workspace.path}
			/>
		);
	}

	return (
		<DropdownMenuSubContent>
			{workspaces.map((workspace) => (
				<SelectCatalog
					icon={(workspace.icon || "layers") as IconCode}
					key={workspace.path}
					onSelect={onSelect}
					workspaceName={workspace.name}
					workspacePath={workspace.path}
				/>
			))}
		</DropdownMenuSubContent>
	);
};

export default SelectTargetWorkspaceAndCatalog;
