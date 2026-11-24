import type { ConnectStorageTrigger } from "@ext/catalog/actions/ConnectStorage";
import { type PublishNewCatalogUrls, usePublishNewCatalog } from "@ext/enterpriseCommon/hooks/usePublishNewCatalog";

const gesCloudPublishUrls: PublishNewCatalogUrls = {
	repositoryName: (creator, oldCatalogName, catalogTitle) =>
		creator.getEnterpriseCloudCatalogRepositoryNameUrl(oldCatalogName, catalogTitle),
	prepare: (creator, oldCatalogName, title, repositoryName) =>
		creator.getPrepareEnterpriseCloudCatalogUrl(oldCatalogName, title, repositoryName),
	init: (creator, repositoryName) => creator.getInitEnterpriseCloudCatalogUrl(repositoryName),
};

export const GesCloudConnectStorage = ({ trigger }: { trigger: ConnectStorageTrigger }) => {
	const { publish, isPublishing } = usePublishNewCatalog(gesCloudPublishUrls);

	return trigger({ isLoading: isPublishing, disabled: isPublishing, onClick: publish });
};
