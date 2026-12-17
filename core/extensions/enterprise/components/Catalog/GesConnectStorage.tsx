import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import SourceDataService from "@core-ui/ContextServices/SourceDataService";
import type { ConnectStorageTrigger } from "@ext/catalog/actions/ConnectStorage";
import { type PublishNewCatalogUrls, usePublishNewCatalog } from "@ext/enterpriseCommon/hooks/usePublishNewCatalog";
import { getEnterpriseSourceData } from "@ext/enterpriseCommon/logic/storage/getEnterpriseSourceData";

const gesPublishUrls: PublishNewCatalogUrls = {
	repositoryName: (creator, oldCatalogName, catalogTitle) =>
		creator.getEnterpriseCatalogRepositoryNameUrl(oldCatalogName, { catalogTitle }),
	checkRepositoryName: (creator, oldCatalogName, repositoryName, group) =>
		creator.getEnterpriseCatalogRepositoryNameUrl(oldCatalogName, { repositoryName, group }),
	prepare: (creator, oldCatalogName, title, repositoryName, group) =>
		creator.getPrepareEnterpriseCatalogUrl(oldCatalogName, title, repositoryName, group),
	init: (creator, repositoryName) => creator.getInitEnterpriseCatalogUrl(repositoryName),
};

export const useGesPublishNewCatalog = () => {
	const { gesUrl } = PageDataContextService.value.conf.enterprise;
	const source = getEnterpriseSourceData(SourceDataService.value ?? [], gesUrl);
	const { publish, isPublishing } = usePublishNewCatalog(gesPublishUrls, source);

	return { publish, isPublishing, canPublish: Boolean(source) };
};

export const GesConnectStorage = ({ trigger }: { trigger: ConnectStorageTrigger }) => {
	const { publish, isPublishing, canPublish } = useGesPublishNewCatalog();

	return trigger({ isLoading: isPublishing, disabled: isPublishing || !canPublish, onClick: publish });
};
