import type ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import { type CatalogLogo, findCatalogLogo } from "@core-ui/ContextServices/CatalogLogoService/catalogLogoHooks";
import Workspace from "@core-ui/ContextServices/Workspace";
import { useApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import type Theme from "@ext/Theme/Theme";
import { useTheme } from "@ext/Theme/useTheme";
import fetchLogoImage from "./fetchLogoImage";
import useCachedLogo, { type CatalogLogoSource } from "./useCachedLogo";

const fetchLoadedCatalogLogo = async (
	apiUrlCreator: ApiUrlCreator,
	catalogName: string,
	theme: Theme,
): Promise<CatalogLogoSource | null> => {
	const found = await findCatalogLogo(apiUrlCreator, catalogName, theme);
	if (!found) return null;
	return "url" in found ? fetchLogoImage(found.url) : found;
};

const useLoadedCatalogLogo = (catalogName: string | undefined): CatalogLogo | null => {
	const apiUrlCreator = useApiUrlCreator();
	const workspacePath = Workspace.current()?.path;
	const theme = useTheme();
	const key = catalogName ? JSON.stringify(["loaded", workspacePath, catalogName, theme]) : null;

	return useCachedLogo(key, () => fetchLoadedCatalogLogo(apiUrlCreator, catalogName, theme));
};

export default useLoadedCatalogLogo;
