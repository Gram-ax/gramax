import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import SourceDataService from "@core-ui/ContextServices/SourceDataService";
import type { ConnectStorageTrigger } from "@ext/catalog/actions/ConnectStorage";
import {
	type PublishGroupPickerConfig,
	type PublishNewCatalogUrls,
	usePublishNewCatalog,
} from "@ext/enterpriseCommon/hooks/usePublishNewCatalog";
import { getEnterpriseSourceData } from "@ext/enterpriseCommon/logic/storage/getEnterpriseSourceData";
import { useMemo } from "react";

const gesPublishUrls: PublishNewCatalogUrls = {
	repositoryName: (creator, oldCatalogName, catalogTitle) =>
		creator.getEnterpriseCatalogRepositoryNameUrl(oldCatalogName, { catalogTitle }),
	prepare: (creator, oldCatalogName, title, repositoryName, group) =>
		creator.getPrepareEnterpriseCatalogUrl(oldCatalogName, title, repositoryName, group),
	init: (creator, repositoryName) => creator.getInitEnterpriseCatalogUrl(repositoryName),
};

export const GesConnectStorage = ({ trigger }: { trigger: ConnectStorageTrigger }) => {
	const { gesUrl } = PageDataContextService.value.conf.enterprise;
	const source = getEnterpriseSourceData(SourceDataService.value ?? [], gesUrl);
	const groupPicker = useMemo<PublishGroupPickerConfig>(
		() => ({
			source,
			checkRepositoryName: (creator, oldCatalogName, group, repositoryName) =>
				creator.getEnterpriseCatalogRepositoryNameUrl(oldCatalogName, { repositoryName, group }),
		}),
		[source],
	);
	const { publish, isPublishing } = usePublishNewCatalog(gesPublishUrls, groupPicker);

	return trigger({ isLoading: isPublishing, disabled: isPublishing || !groupPicker.source, onClick: publish });
};
