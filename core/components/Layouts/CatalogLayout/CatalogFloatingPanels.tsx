import PageDataContext from "@core-ui/ContextServices/PageDataContext";
import WorkspaceService from "@core-ui/ContextServices/Workspace";
import { useIsEditorApp } from "@core-ui/hooks/useIsEditorApp";
import { usePlatform } from "@core-ui/hooks/usePlatform";
import { useCatalogPropsStore } from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";
import { extractCatalogName } from "@core-ui/utils/extractCatalogName";
import { AgentChatPanel } from "@ext/agent/components/panel/AgentChatPanel";
import { AgentSkillsPanel } from "@ext/agent/components/skills/panel/AgentSkillsPanel";
import { CatalogReportPanel } from "@ext/catalog/report/components/CatalogReportPanel";
import { CatalogViewPanel } from "@ext/catalog/views/components/CatalogViewPanel";
import { ReaderCommentsPanel } from "@ext/enterprise/feedback/components/ReaderCommentsPanel";
import { BranchPanel } from "@ext/git/actions/Branch/BranchPanel/BranchPanel";
import { HistoryPanel } from "@ext/git/actions/Revisions/HistoryPanel/HistoryPanel";
import { MergeRequestPanel } from "@ext/git/core/GitMergeRequest/MergeRequestPanel/MergeRequestPanel";
import { MergeRequestStateSync } from "@ext/git/core/GitMergeRequest/MergeRequestPanel/MergeRequestStateSync";
import { PublishPanel } from "@ext/git/core/GitPublish/PublishPanel/PublishPanel";
import { InboxPanel } from "@ext/inbox/components/InboxPanel/InboxPanel";
import { FragmentsPanel } from "@ext/markdown/elements/fragment/edit/components/FragmentsPanel/FragmentsPanel";
import { ReviewPanel } from "@ext/review/components/ReviewPanel/ReviewPanel";
import PermissionService from "@ext/security/logic/Permission/components/PermissionService";
import { editCatalogContentPermission } from "@ext/security/logic/Permission/Permissions";
import { useIsStorageConnected } from "@ext/storage/logic/utils/useStorage";
import { TemplatesPanel } from "@ext/templates/components/TemplatesPanel/TemplatesPanel";

export const CatalogFloatingPanels = () => {
	const { isDocportal } = usePlatform();
	const isEditorApp = useIsEditorApp();
	const isCatalogReadOnly = PageDataContext.value?.conf?.isCatalogReadOnly;
	const workspacePath = WorkspaceService.current()?.path;
	const catalogName = useCatalogPropsStore((state) => extractCatalogName(state.data?.name));
	// A reviewer is read-only on any branch outside their list; the panel is how they reach an allowed one.
	const canEditCatalogContent = PermissionService.useCheckPermission(
		editCatalogContentPermission,
		workspacePath,
		catalogName,
	);
	// Panels stay open across catalogs; a catalog without storage has no repository to diff or to read branches from.
	const isStorageConnected = useIsStorageConnected();
	const repositoryError = useCatalogPropsStore((state) => state.data?.repositoryError);
	const hasRepository = isStorageConnected && !repositoryError;
	const canShowMergeRequestPanel =
		isEditorApp || (!isDocportal && isCatalogReadOnly === false && canEditCatalogContent);

	return (
		<>
			{!isDocportal && <MergeRequestStateSync />}
			{canShowMergeRequestPanel && <MergeRequestPanel />}
			{isEditorApp && (
				<>
					{hasRepository && <PublishPanel />}
					<ReviewPanel />
					<InboxPanel />
					<CatalogReportPanel />
					<AgentChatPanel />
					<AgentSkillsPanel />
					<TemplatesPanel />
					<FragmentsPanel />
				</>
			)}
			{isDocportal && <AgentChatPanel />}
			{!isDocportal && <CatalogViewPanel />}
			{!isDocportal && <HistoryPanel />}
			{!isDocportal && <ReaderCommentsPanel />}
			{(isDocportal || (canEditCatalogContent && hasRepository)) && <BranchPanel />}
		</>
	);
};
