import WorkspaceAssetsService from "@core-ui/ContextServices/WorkspaceAssetsService";
import { useTheme } from "@ext/Theme/useTheme";
import { HomeLogoImage } from "./HomeLogoImage";

export const HomeLogo = () => {
	const theme = useTheme();
	const { homeLogo } = WorkspaceAssetsService.value();

	return <HomeLogoImage src={homeLogo} theme={theme} />;
};
