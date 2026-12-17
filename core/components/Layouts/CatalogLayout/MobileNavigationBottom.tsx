import ConnectStorageToolbar from "@components/Layouts/CatalogLayout/LeftNavigation/ConnectStorageToolbar";
import PublishButton from "@components/Layouts/CatalogLayout/LeftNavigation/PublishButton";
import { BranchButton } from "@components/Layouts/CatalogLayout/RightNavigation/BranchButton";
import { HistoryButton } from "@components/Layouts/CatalogLayout/RightNavigation/HistoryButton";
import { usePlatform } from "@core-ui/hooks/usePlatform";
import { useCatalogPropsStore } from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";
import useIsOffline from "@ext/errorHandlers/hooks/useIsOffline";
import Sync from "@ext/git/actions/Sync/components/Sync";
import t from "@ext/localization/locale/translate";
import { useIsStorageConnected } from "@ext/storage/logic/utils/useStorage";
import { GlassToolbar, GlassToolbarSeparator } from "@ui-kit/GlassToolbar";
import { VIEWPORT_PADDING } from "../../../ui-kit/lib/floating";

interface MobileNavigationBottomProps {
	closeNavigation: () => void;
	syncOnly?: boolean;
}

const MobileNavigationBottom = ({ closeNavigation, syncOnly = false }: MobileNavigationBottomProps) => {
	const isOffline = useIsOffline();
	const { isDocportal } = usePlatform();
	const isStorageConnected = useIsStorageConnected();
	const repositoryError = useCatalogPropsStore((state) => state.data?.repositoryError);

	if (syncOnly && (!isStorageConnected || repositoryError)) return null;

	return (
		<div
			className="flex justify-center lg:hidden"
			data-qa="qa-status-bar"
			data-testid="mobile-navigation-bottom"
			style={{ paddingInline: VIEWPORT_PADDING, paddingBottom: VIEWPORT_PADDING }}
		>
			{isStorageConnected ? (
				<GlassToolbar
					className={
						syncOnly
							? "relative w-fit max-w-full overflow-visible"
							: "relative w-fit max-w-full overflow-visible pr-1"
					}
					variant={syncOnly ? "single" : "default"}
				>
					<Sync disable={isOffline} />
					{!syncOnly && <BranchButton disabled={isOffline} iconOnly onToggle={closeNavigation} />}
					{!isDocportal && !syncOnly && (
						<>
							<HistoryButton onToggle={closeNavigation} />
							<GlassToolbarSeparator />
							<PublishButton
								disable={isOffline}
								disabledReason={isOffline ? t("disabled-reason.publish-offline") : undefined}
								iconOnly
								onToggle={closeNavigation}
							/>
						</>
					)}
				</GlassToolbar>
			) : (
				<ConnectStorageToolbar />
			)}
		</div>
	);
};

export default MobileNavigationBottom;
