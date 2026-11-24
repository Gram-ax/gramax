import WorkspaceAssetsService from "@core-ui/ContextServices/WorkspaceAssetsService";
import { useSetting } from "@ext/settings/logic/hooks";
import { HomeLogoImage } from "./HomeLogoImage";

export const HomeLogo = () => {
	const [theme] = useSetting("general.theme");
	const { homeLogo } = WorkspaceAssetsService.value();

	return <HomeLogoImage src={homeLogo} theme={theme} />;
};
