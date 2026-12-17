import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import SourceDataService from "@core-ui/ContextServices/SourceDataService";
import { ServiceUnavailableState } from "@ext/enterprise/components/admin/ui-kit/ServiceUnavailableState";
import EnterpriseApi from "@ext/enterprise/EnterpriseApi";
import AccessTokensComponent from "@ext/enterpriseCommon/components/accessTokens/AccessTokensComponent";
import { getEnterpriseSourceData } from "@ext/enterpriseCommon/logic/storage/getEnterpriseSourceData";
import { SettingsEmptyState } from "@ext/settings/components/shared";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import t from "../../../../../localization/locale/translate";
import { useAdminHeader } from "../../hooks/useAdminHeader";

const GesAccessTokensComponentHeader = ({ title }: { title: ReactNode }) => {
	useAdminHeader({ title, titleClassName: "items-baseline" });

	return null;
};

const GesAccessTokensComponent = () => {
	const gesUrl = PageDataContextService.value.conf.enterprise?.gesUrl;
	const sourceDatas = SourceDataService.value;
	const token = useMemo(() => getEnterpriseSourceData(sourceDatas, gesUrl)?.token, [gesUrl]);
	const enterpriseApi = useMemo(() => new EnterpriseApi(gesUrl), [gesUrl]);

	const [isHealthy, setIsHealthy] = useState<boolean | null>(null);
	const [healthChecking, setHealthChecking] = useState(true);

	const [healthcheckAttempt, setHealthcheckAttempt] = useState(0);

	// biome-ignore lint/correctness/useExhaustiveDependencies: healthcheckAttempt reruns the check on retry
	useEffect(() => {
		setHealthChecking(true);
		void enterpriseApi
			.healthcheckAccessTokens(token)
			.then(setIsHealthy)
			.finally(() => setHealthChecking(false));
	}, [enterpriseApi, token, healthcheckAttempt]);

	const getTokens = useMemo(() => () => enterpriseApi.getAccessTokens(token), [enterpriseApi, token]);

	const createToken = useMemo(
		() => (payload: { name: string; expiresAt: string }) => enterpriseApi.createAccessToken(token, payload),
		[enterpriseApi, token],
	);

	const revokeToken = useMemo(
		() => (id: string) => enterpriseApi.revokeAccessToken(token, id),
		[enterpriseApi, token],
	);

	if (!healthChecking && isHealthy === false)
		return (
			<>
				<GesAccessTokensComponentHeader title={t("enterprise.admin.pages.accessTokens")} />
				<ServiceUnavailableState onRetry={() => setHealthcheckAttempt((count) => count + 1)} service="tokens" />
			</>
		);

	return (
		<AccessTokensComponent
			createToken={createToken}
			getTokens={getTokens}
			pending={healthChecking}
			renderEmptyState={({ onCreate, searchQuery }) => (
				<SettingsEmptyState
					action={
						searchQuery
							? undefined
							: { label: t("enterprise-cloud.org-settings.tokens.create"), onClick: onCreate }
					}
					description={
						searchQuery
							? t("settings-empty.search-by-name", { query: searchQuery })
							: t("enterprise-cloud.org-settings.tokens.empty-state.description")
					}
					icon={searchQuery ? "search-x" : "key-round"}
					title={t(
						searchQuery
							? "settings-empty.search.title"
							: "enterprise-cloud.org-settings.tokens.empty-state.title",
					)}
				/>
			)}
			renderHeader={({ title }) => <GesAccessTokensComponentHeader title={title} />}
			revokeToken={revokeToken}
			serverUrl={gesUrl}
		/>
	);
};

export default GesAccessTokensComponent;
