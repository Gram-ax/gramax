import PageDataContextService from "@core-ui/ContextServices/PageDataContext";

export function useIsEnterprise(): boolean {
	const conf = PageDataContextService.value?.conf;
	const enterprise = conf?.enterprise;
	return Boolean(enterprise?.gesUrl || (conf?.activeGesUrl && conf.activeGesUrl === enterprise?.gesUrl));
}
