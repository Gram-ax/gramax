import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import { OrganizationSettingsEmptyState } from "@ext/enterprise-cloud/components/organizationSettings/components/OrganizationSettingsEmptyState";
import { GesCloudApi } from "@ext/enterprise-cloud/GesCloudApi";
import t from "@ext/localization/locale/translate";
import { useMemo } from "react";
import AccessTokensComponent from "../../../../../enterpriseCommon/components/accessTokens/AccessTokensComponent";
import { StickyHeader } from "../../components/StickyHeader";

const GesCloudTokensComponent = () => {
	const { url: gesCloudUrl } = PageDataContextService.value.conf.enterpriseCloud;
	const gesCloudApi = useMemo(() => new GesCloudApi(gesCloudUrl), [gesCloudUrl]);

	const getTokens = useMemo(() => () => gesCloudApi.getTokens(), [gesCloudApi]);

	const createToken = useMemo(
		() => (payload: { name: string; expiresAt: string }) => gesCloudApi.createToken(payload),
		[gesCloudApi],
	);

	const revokeToken = useMemo(() => (id: string | number) => gesCloudApi.revokeToken(id as number), [gesCloudApi]);

	return (
		<AccessTokensComponent
			createToken={createToken}
			getTokens={getTokens}
			renderEmptyState={({ onCreate, searchQuery }) => (
				<OrganizationSettingsEmptyState
					action={
						searchQuery
							? undefined
							: { label: t("enterprise-cloud.org-settings.tokens.create"), onClick: onCreate }
					}
					description={
						searchQuery
							? t("enterprise-cloud.org-settings.tokens.empty-search.description", { query: searchQuery })
							: t("enterprise-cloud.org-settings.tokens.empty-state.description")
					}
					icon={searchQuery ? "search-x" : "key-round"}
					title={t(
						`enterprise-cloud.org-settings.tokens.${searchQuery ? "empty-search" : "empty-state"}.title`,
					)}
				/>
			)}
			renderHeader={({ title }) => <StickyHeader className="items-baseline" title={title} />}
			revokeToken={revokeToken}
			serverUrl={gesCloudUrl}
		/>
	);
};

export default GesCloudTokensComponent;
