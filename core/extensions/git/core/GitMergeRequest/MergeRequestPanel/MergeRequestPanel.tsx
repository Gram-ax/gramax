import { useApi } from "@core-ui/hooks/useApi";
import { useApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import { useCatalogPropsStore } from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";
import useIsOffline from "@ext/errorHandlers/hooks/useIsOffline";
import BranchUpdaterService from "@ext/git/actions/Branch/BranchUpdaterService/logic/BranchUpdaterService";
import OnBranchUpdateCaller from "@ext/git/actions/Branch/BranchUpdaterService/model/OnBranchUpdateCaller";
import getCommitOidFromPathname from "@ext/git/actions/Revisions/logic/utils/getCommitOidFromPathname";
import MergeRequestTab from "@ext/git/core/GitMergeRequest/components/MergeRequestTab";
import { MERGE_REQUEST_PANEL_ID } from "@ext/git/core/GitMergeRequest/constants";
import { cancelScheduleFirst } from "@ext/git/core/GitMergeRequest/logic/schedule/scheduleActions";
import { useScheduleClient } from "@ext/git/core/GitMergeRequest/logic/schedule/scheduleClient";
import { useMergeRequestStore } from "@ext/git/core/GitMergeRequest/logic/store/MergeRequestStore";
import t from "@ext/localization/locale/translate";
import {
	FloatingPanel,
	PanelEmptyState,
	PanelEmptyStateDescription,
	PanelEmptyStateIcon,
	PanelEmptyStateTitle,
} from "@ui-kit/FloatingPanel";
import { ComponentVariantProvider } from "@ui-kit/Providers";
import { MergeRequestPanelMenu } from "./MergeRequestPanelMenu";
import { useMergeRequestPanelAvailability } from "./useMergeRequestPanelAvailability";
import { useRestoreArticleViewOnPanelClose } from "./useRestoreArticleViewOnPanelClose";

export const MergeRequestPanel = () => {
	const isOffline = useIsOffline();
	// MergeRequestStateSync keeps the store current; the panel only shows it.
	const { mergeRequest, isDraft } = useMergeRequestStore((state) => ({
		mergeRequest: state.mergeRequest,
		isDraft: state.isDraft,
	}));
	const isCatalogRevision = useCatalogPropsStore((state) => Boolean(getCommitOidFromPathname(state.data?.name)));
	useMergeRequestPanelAvailability(!!mergeRequest && !isCatalogRevision);
	useRestoreArticleViewOnPanelClose();
	const apiUrlCreator = useApiUrlCreator();
	const scheduleClient = useScheduleClient();
	const { call: deleteMergeRequest } = useApi({
		url: (api) => api.deleteMergeRequest(),
		onDone: () => BranchUpdaterService.updateBranch(apiUrlCreator, OnBranchUpdateCaller.MergeRequest),
	});

	return (
		<FloatingPanel
			headerActions={
				mergeRequest && (
					<MergeRequestPanelMenu
						onDelete={async () => {
							if (await cancelScheduleFirst(scheduleClient, mergeRequest)) await deleteMergeRequest();
						}}
					/>
				)
			}
			icon="git-pull-request-arrow"
			id={MERGE_REQUEST_PANEL_ID}
			interactionDisabled={isOffline}
			title={t("git.merge-requests.name")}
		>
			<ComponentVariantProvider variant="glass">
				<div className="flex min-h-0 flex-1 flex-col">
					{mergeRequest ? (
						<MergeRequestTab isDraft={isDraft} mergeRequest={mergeRequest} />
					) : (
						<PanelEmptyState>
							<PanelEmptyStateIcon icon="git-pull-request" />
							<PanelEmptyStateTitle>{t("git.merge-requests.empty-state.title")}</PanelEmptyStateTitle>
							<PanelEmptyStateDescription className="max-w-64">
								{t("git.merge-requests.empty-state.description")}
							</PanelEmptyStateDescription>
						</PanelEmptyState>
					)}
				</div>
			</ComponentVariantProvider>
		</FloatingPanel>
	);
};
