import WorkspaceService from "@core-ui/ContextServices/Workspace";
import { usePlatform } from "@core-ui/hooks/usePlatform";
import { useCatalogPropsStore } from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";
import { extractCatalogName } from "@core-ui/utils/extractCatalogName";
import useIsOffline from "@ext/errorHandlers/hooks/useIsOffline";
import t from "@ext/localization/locale/translate";
import PermissionService from "@ext/security/logic/Permission/components/PermissionService";
import { editCatalogContentPermission, editCatalogPermission } from "@ext/security/logic/Permission/Permissions";
import { FloatingPanel, PanelHeaderButton, PanelHeaderMenuGroup } from "@ui-kit/FloatingPanel";
import { BranchPanelContent } from "./BranchPanelContent";
import { BranchCheckoutModeToggle } from "./components/BranchCheckoutModeToggle";
import { BRANCH_PANEL_ID } from "./constants";
import { useBranchCreationStore } from "./logic/useBranchCreationStore";

export const BranchPanel = () => {
	const { isDocportal } = usePlatform();
	const workspacePath = WorkspaceService.current()?.path;
	const catalogName = useCatalogPropsStore((state) => extractCatalogName(state.data?.name));
	const canEditCatalog = PermissionService.useCheckPermission(editCatalogPermission, workspacePath, catalogName);
	const canEditCatalogContent = PermissionService.useCheckPermission(
		editCatalogContentPermission,
		workspacePath,
		catalogName,
	);
	const isCreating = useBranchCreationStore((state) => state.isCreating);
	const setIsCreating = useBranchCreationStore((state) => state.setIsCreating);
	const isOffline = useIsOffline();

	const allowCreate = !isDocportal && canEditCatalog;
	const allowActions = !isDocportal && canEditCatalogContent;

	return (
		<FloatingPanel
			headerActions={
				<>
					{allowCreate && (
						<PanelHeaderButton
							data-testid="create-branch"
							icon="plus"
							label={t("add-new-branch")}
							onClick={() => setIsCreating(!isCreating)}
							size="md"
						/>
					)}
					{!isDocportal && (
						<PanelHeaderMenuGroup
							data-testid="branch-checkout-settings"
							icon="ellipsis"
							label={t("actions")}
						>
							<BranchCheckoutModeToggle />
						</PanelHeaderMenuGroup>
					)}
				</>
			}
			icon="git-branch"
			id={BRANCH_PANEL_ID}
			interactionDisabled={isOffline}
			title={t("branches")}
		>
			<BranchPanelContent
				allowActions={allowActions}
				allowCreate={allowCreate}
				isCreating={isCreating}
				setIsCreating={setIsCreating}
			/>
		</FloatingPanel>
	);
};
