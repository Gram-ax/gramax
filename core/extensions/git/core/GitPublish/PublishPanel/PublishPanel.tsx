import { useCatalogPropsStore } from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";
import { extractCatalogName } from "@core-ui/utils/extractCatalogName";
import useIsOffline from "@ext/errorHandlers/hooks/useIsOffline";
import DiffExtendedModeToggle from "@ext/git/core/Diff/components/Changes/DiffExtendedModeToggle";
import useRevivedPublish from "@ext/git/core/GitPublish/useRevivedPublish";
import t from "@ext/localization/locale/translate";
import { FloatingPanel, useFloatingPanelStore } from "@ui-kit/FloatingPanel";
import { ComponentVariantProvider } from "@ui-kit/Providers";
import { useEffect } from "react";
import { PUBLISH_PANEL_ID } from "./constants";
import { PublishPanelContent } from "./PublishPanelContent";

export const PublishPanel = () => {
	const isOffline = useIsOffline();
	const catalogName = useCatalogPropsStore((state) => extractCatalogName(state.data?.name));
	useRevivedPublish();

	useEffect(() => {
		if (!catalogName) return;
		return () => useFloatingPanelStore.getState().setIsOpen(PUBLISH_PANEL_ID, false);
	}, [catalogName]);

	return (
		<FloatingPanel
			headerActions={<DiffExtendedModeToggle />}
			icon="cloud-upload"
			id={PUBLISH_PANEL_ID}
			interactionDisabled={isOffline}
			title={t("git.publish.name")}
		>
			<ComponentVariantProvider variant="glass">
				<div className="flex min-h-0 flex-1 flex-col">
					<PublishPanelContent key={catalogName} />
				</div>
			</ComponentVariantProvider>
		</FloatingPanel>
	);
};
