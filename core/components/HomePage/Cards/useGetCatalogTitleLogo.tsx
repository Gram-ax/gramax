import resolveModule from "@app/resolveModule/frontend";
import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import { usePlatform } from "@core-ui/hooks/usePlatform";
import { useApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import CloudApi from "@ext/static/logic/CloudApi";
import getCloudLoginByLocation from "@ext/static/logic/getCloudLoginByLocation";
import Theme from "@ext/Theme/Theme";
import { useTheme } from "@ext/Theme/useTheme";
import { useState } from "react";

const useGetCatalogTitleLogo = (catalogName: string, deps: Array<unknown> = []) => {
	const apiUrlCreator = useApiUrlCreator();
	const theme = useTheme();
	const { isStatic } = usePlatform();

	const cloudServiceUrl = PageDataContextService.value?.conf.cloudServiceUrl;
	const isInCloud = isStatic && typeof window !== "undefined" && !!cloudServiceUrl;
	const [cloudApi] = useState(() => new CloudApi(cloudServiceUrl));

	const image = resolveModule("useImage")(isInCloud ? null : apiUrlCreator.getLogoUrl(catalogName, theme), deps);

	if (isInCloud) {
		const login = getCloudLoginByLocation(window.location);
		return cloudApi.getCatalogLogoUrl(catalogName, theme ?? Theme.light, login);
	}

	return image;
};

export default useGetCatalogTitleLogo;
