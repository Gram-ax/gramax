import type { CatalogLogo } from "@core-ui/ContextServices/CatalogLogoService/catalogLogoHooks";
import Workspace from "@core-ui/ContextServices/Workspace";
import { useApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import { resolveRawLogo } from "@ext/catalog/logo/catalogLogoIcon";
import type { CatalogLink } from "@ext/navigation/NavigationLinks";
import Theme from "@ext/Theme/Theme";
import { useTheme } from "@ext/Theme/useTheme";
import fetchLogoImage from "./fetchLogoImage";
import useCachedLogo from "./useCachedLogo";

const useLoadedCatalogLogo = (link: CatalogLink | undefined): CatalogLogo | null => {
	const apiUrlCreator = useApiUrlCreator();
	const workspacePath = Workspace.current()?.path;
	const theme = useTheme();
	const logo = theme === Theme.dark ? (link?.logoDark ?? link?.logo) : link?.logo;
	const rawLogo = resolveRawLogo(logo);
	const key = logo && !rawLogo ? JSON.stringify(["loaded", workspacePath, link.name, theme]) : null;

	const imageLogo = useCachedLogo(key, () => fetchLogoImage(apiUrlCreator.getLogoUrl(link.name, theme)));
	return rawLogo ?? imageLogo;
};

export default useLoadedCatalogLogo;
