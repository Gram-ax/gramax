import type { EnterpriseCloudConfig } from "@app/config/AppConfig";
import EnterpriseApi from "@ext/enterprise/EnterpriseApi";
import type { AvailableCatalog, CatalogTitleCheckResult } from "@ext/enterprise/types/AvailableCatalog";
import { GesCloudApi } from "@ext/enterprise-cloud/GesCloudApi";
import type Theme from "@ext/Theme/Theme";

export interface AvailableCatalogsServer {
	url: string;
	list(): Promise<AvailableCatalog[]>;
	checkTitle(title: string, excludeRepos: string[]): Promise<CatalogTitleCheckResult>;
	logo(repo: string, theme: Theme): Promise<Blob | null>;
}

export const gesServer = (url: string, token: string): AvailableCatalogsServer => {
	const api = new EnterpriseApi(url);
	return {
		url,
		list: () => api.getAvailableCatalogs(token),
		checkTitle: (title, excludeRepos) => api.checkCatalogTitle(token, { title, excludeRepos }),
		logo: (repo, theme) => api.getCatalogLogo(token, repo, theme),
	};
};

export const gesCloudServer = (url: string): AvailableCatalogsServer => {
	const api = new GesCloudApi(url);
	return {
		url,
		list: () => api.getAvailableCatalogs(),
		checkTitle: (title, excludeRepos) => api.checkCatalogTitle(title, excludeRepos),
		logo: (repo, theme) => api.getCatalogLogo(repo, theme),
	};
};

export const getClientServerUrl = (
	enterpriseCloud: EnterpriseCloudConfig,
	gesUrl: string | undefined,
): { url: string; isCloud: boolean } | undefined => {
	if (enterpriseCloud.url && enterpriseCloud.enabled) return { url: enterpriseCloud.url, isCloud: true };
	if (gesUrl) return { url: gesUrl, isCloud: false };
};
