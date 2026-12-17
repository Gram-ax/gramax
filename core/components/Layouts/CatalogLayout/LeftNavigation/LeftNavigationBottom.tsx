import { usePlatform } from "@core-ui/hooks/usePlatform";
import { useCatalogPropsStore } from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";
import useIsOffline from "@ext/errorHandlers/hooks/useIsOffline";
import RepositoryBroken from "@ext/git/actions/RepositoryBroken";
import Sync from "@ext/git/actions/Sync/components/Sync";
import { usePublishDisabledReason } from "@ext/git/core/GitPublish/usePublishDisabledReason";
import t from "@ext/localization/locale/translate";
import { useIsStorageConnected } from "@ext/storage/logic/utils/useStorage";
import { GlassToolbar, GlassToolbarButton, GlassToolbarIcon, GlassToolbarSeparator } from "@ui-kit/GlassToolbar";
import ConnectStorageToolbar from "./ConnectStorageToolbar";
import { OfflineButton } from "./OfflineButton";
import PublishButton from "./PublishButton";

interface LeftNavigationBottomProps {
	syncOnly?: boolean;
}

const LeftNavigationBottom = ({ syncOnly = false }: LeftNavigationBottomProps) => {
	const isOffline = useIsOffline();
	const { isDocportal } = usePlatform();
	const isStorageConnected = useIsStorageConnected();
	const repositoryError = useCatalogPropsStore((state) => state.data?.repositoryError);
	const publishDisabledReason = usePublishDisabledReason();

	if (syncOnly && (!isStorageConnected || repositoryError)) return null;

	const actionsToolbar = (
		<GlassToolbar
			className={isDocportal || syncOnly ? "w-fit" : "w-fit pr-1"}
			variant={isDocportal || syncOnly ? "single" : "default"}
		>
			<Sync disable={isOffline} />
			{!isDocportal && !syncOnly && (
				<>
					<GlassToolbarSeparator />
					<PublishButton disable={!!publishDisabledReason} disabledReason={publishDisabledReason} />
				</>
			)}
		</GlassToolbar>
	);

	return (
		<div className="flex items-center gap-2" data-qa="qa-status-bar" data-testid="left-navigation-bottom">
			{!isStorageConnected ? (
				<ConnectStorageToolbar />
			) : repositoryError ? (
				<GlassToolbar className="w-fit px-1">
					<RepositoryBroken
						error={repositoryError}
						trigger={
							<GlassToolbarButton aria-label={t("git.error.broken.tooltip")} focusable>
								<GlassToolbarIcon icon="cloud-alert" />
							</GlassToolbarButton>
						}
					/>
				</GlassToolbar>
			) : (
				actionsToolbar
			)}
			{isOffline && !isDocportal && (
				<GlassToolbar variant="single">
					<OfflineButton />
				</GlassToolbar>
			)}
		</div>
	);
};
export default LeftNavigationBottom;
