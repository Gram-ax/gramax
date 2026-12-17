import { type PortalProps, resolvePortalProps } from "@core/FileStructue/Catalog/portalProps";
import { usePlatform } from "@core-ui/hooks/usePlatform";
import { useCatalogPropsStore } from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";

export const isDownloadAllowed = (isDocportal: boolean, portal: PortalProps | null | undefined): boolean =>
	!isDocportal || resolvePortalProps(portal).download;

export const useIsDownloadAllowed = (): boolean => {
	const { isDocportal } = usePlatform();
	const portal = useCatalogPropsStore((state) => state.data?.portal);

	return isDownloadAllowed(isDocportal, portal);
};
