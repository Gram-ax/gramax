import type { ConnectStorageTrigger } from "@ext/catalog/actions/ConnectStorage";
import { type PublishNewCatalogUrls, usePublishNewCatalog } from "@ext/enterpriseCommon/hooks/usePublishNewCatalog";

const gesCloudPublishUrls: PublishNewCatalogUrls = {
	repositoryName: (creator, oldCatalogName, catalogTitle) =>
		creator.getEnterpriseCloudCatalogRepositoryNameUrl(oldCatalogName, catalogTitle),
	checkRepositoryName: (creator, oldCatalogName, repositoryName) =>
		creator.getCheckEnterpriseCloudCatalogRepositoryNameUrl(oldCatalogName, repositoryName),
	prepare: (creator, oldCatalogName, title, repositoryName) =>
		creator.getPrepareEnterpriseCloudCatalogUrl(oldCatalogName, title, repositoryName),
	init: (creator, repositoryName) => creator.getInitEnterpriseCloudCatalogUrl(repositoryName),
};

export const useGesCloudPublishNewCatalog = () => usePublishNewCatalog(gesCloudPublishUrls);

export const GesCloudConnectStorage = ({ trigger }: { trigger: ConnectStorageTrigger }) => {
	const { publish, isPublishing } = useGesCloudPublishNewCatalog();

	return trigger({ isLoading: isPublishing, disabled: isPublishing, onClick: publish });
};
