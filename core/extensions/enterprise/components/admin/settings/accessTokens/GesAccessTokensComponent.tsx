import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import SourceDataService from "@core-ui/ContextServices/SourceDataService";
import { TabInitialLoader } from "@ext/enterprise/components/admin/ui-kit/TabInitialLoader";
import EnterpriseApi from "@ext/enterprise/EnterpriseApi";
import AccessTokensComponent from "@ext/enterpriseCommon/components/accessTokens/AccessTokensComponent";
import { getEnterpriseSourceData } from "@ext/enterpriseCommon/logic/storage/getEnterpriseSourceData";
import { Button } from "@ui-kit/Button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui-kit/Tooltip";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import t from "../../../../../localization/locale/translate";
import { useAdminHeader } from "../../hooks/useAdminHeader";

const GesAccessTokensComponentHeader = ({ title, isHealthy }: { title: ReactNode; isHealthy: boolean }) => {
	useAdminHeader({
		title: (
			<>
				{title}
				{isHealthy === false && (
					<Tooltip>
						<TooltipTrigger asChild>
							<Button
								className="p-0 h-auto"
								size="sm"
								startIcon="circle-alert"
								status="error"
								variant="text"
							/>
						</TooltipTrigger>
						<TooltipContent className="font-sans font-normal">
							{t("enterprise.admin.access-tokens.service-unavailable")}
						</TooltipContent>
					</Tooltip>
				)}
			</>
		),
		titleClassName: "items-baseline",
	});

	return null;
};

const GesAccessTokensComponent = () => {
	const gesUrl = PageDataContextService.value.conf.enterprise?.gesUrl;
	const sourceDatas = SourceDataService.value;
	const token = useMemo(() => getEnterpriseSourceData(sourceDatas, gesUrl)?.token, [gesUrl]);
	const enterpriseApi = useMemo(() => new EnterpriseApi(gesUrl), [gesUrl]);

	const [isHealthy, setIsHealthy] = useState<boolean | null>(null);
	const [healthChecking, setHealthChecking] = useState(true);

	useEffect(() => {
		void enterpriseApi
			.healthcheckAccessTokens(token)
			.then(setIsHealthy)
			.finally(() => setHealthChecking(false));
	}, [enterpriseApi, token]);

	const getTokens = useMemo(() => () => enterpriseApi.getAccessTokens(token), [enterpriseApi, token]);

	const createToken = useMemo(
		() => (payload: { name: string; expiresAt: string }) => enterpriseApi.createAccessToken(token, payload),
		[enterpriseApi, token],
	);

	const revokeToken = useMemo(
		() => (id: string) => enterpriseApi.revokeAccessToken(token, id),
		[enterpriseApi, token],
	);

	if (healthChecking) return <TabInitialLoader />;

	return (
		<AccessTokensComponent
			createToken={createToken}
			getTokens={getTokens}
			renderHeader={({ title }) => <GesAccessTokensComponentHeader isHealthy={isHealthy} title={title} />}
			revokeToken={revokeToken}
			serverUrl={gesUrl}
		/>
	);
};

export default GesAccessTokensComponent;
