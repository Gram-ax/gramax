import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import SourceDataService from "@core-ui/ContextServices/SourceDataService";
import { getEnterpriseSourceData } from "@ext/enterpriseCommon/logic/storage/getEnterpriseSourceData";
import { useMemo } from "react";

export const useGesSocketCredentials = () => {
	const context = PageDataContextService.value;
	const sourceDatas = SourceDataService.value;
	const gesUrl = context?.conf?.enterprise?.gesUrl;
	const userEmail = context?.user?.info?.mail;
	// biome-ignore lint/correctness/useExhaustiveDependencies: sourceDatas is reactive service state, token must recompute with it
	const token = useMemo(
		() => (gesUrl ? getEnterpriseSourceData(sourceDatas, gesUrl)?.token : undefined),
		[sourceDatas, gesUrl],
	);
	return { gesUrl, userEmail, token };
};
