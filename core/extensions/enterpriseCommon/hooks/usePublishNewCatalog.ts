import { NEW_CATALOG_NAME } from "@app/config/const";
import { useRouter } from "@core/Api/useRouter";
import type ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import FetchService from "@core-ui/ApiServices/FetchService";
import MimeTypes from "@core-ui/ApiServices/Types/MimeTypes";
import type Url from "@core-ui/ApiServices/Types/Url";
import ModalToOpenService from "@core-ui/ContextServices/ModalToOpenService/ModalToOpenService";
import ModalToOpen from "@core-ui/ContextServices/ModalToOpenService/model/ModalsToOpen";
import { useGetApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import { useCatalogPropsStoreApi } from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";
import type { PublishNewCatalogModal } from "@ext/enterpriseCommon/components/PublishNewCatalogModal";
import { getRepositoryNameByTitle } from "@ext/enterpriseCommon/logic/Catalog/getRepositoryNameByTitle";
import type {
	CatalogRepositoryNameResponse,
	InitNewCatalogResult,
	PrepareNewCatalogResult,
} from "@ext/enterpriseCommon/logic/Catalog/InitNewCatalogResult";
import ErrorConfirmService from "@ext/errorHandlers/client/ErrorConfirmService";
import type GitSourceData from "@ext/git/core/model/GitSourceData.schema";
import { type ComponentProps, useCallback, useState } from "react";

export interface PublishNewCatalogUrls {
	repositoryName: (apiUrlCreator: ApiUrlCreator, oldCatalogName: string, catalogTitle: string) => Url;
	prepare: (
		apiUrlCreator: ApiUrlCreator,
		oldCatalogName: string,
		newCatalogTitle: string,
		newRepositoryName: string,
		group?: string,
	) => Url;
	init: (apiUrlCreator: ApiUrlCreator, repositoryName: string) => Url;
}

/** A workspace that lets the user pick the group: where the groups come from and how a name is checked in one. */
export interface PublishGroupPickerConfig {
	source: GitSourceData;
	checkRepositoryName: (
		apiUrlCreator: ApiUrlCreator,
		oldCatalogName: string,
		group: string,
		repositoryName: string,
	) => Url;
}

export const usePublishNewCatalog = (urls: PublishNewCatalogUrls, groupPicker?: PublishGroupPickerConfig) => {
	const catalogPropsStore = useCatalogPropsStoreApi();
	const getApiUrlCreator = useGetApiUrlCreator();
	const router = useRouter();
	const [isPublishing, setIsPublishing] = useState(false);

	const connectStorage = useCallback(
		async (newCatalogTitle: string, newRepositoryName: string, group?: string) => {
			const apiUrlCreator = getApiUrlCreator();
			const oldCatalogName = catalogPropsStore.getState().data.repositoryName;

			const prepareRes = await FetchService.fetch<PrepareNewCatalogResult>(
				urls.prepare(apiUrlCreator, oldCatalogName, newCatalogTitle, newRepositoryName, group),
			);
			if (!prepareRes.ok) return;

			const prepareResult = await prepareRes.json();
			if (prepareResult.success === false) return prepareResult;

			catalogPropsStore.getState().update(prepareResult.catalogProps);

			const res = await FetchService.fetch<InitNewCatalogResult>(
				urls.init(apiUrlCreator, prepareResult.catalogProps.repositoryName),
				JSON.stringify(prepareResult.data),
				MimeTypes.json,
			);
			if (!res.ok) return;

			const result = await res.json();
			catalogPropsStore.getState().update(result.catalogProps);
			await router.pushPath(result.catalogProps.link.pathname);
			return result;
		},
		[urls, catalogPropsStore, router, getApiUrlCreator],
	);

	const getRepositoryName = useCallback(
		async (catalogTitle: string) => {
			const oldCatalogName = catalogPropsStore.getState().data.repositoryName;
			const res = await FetchService.fetch<CatalogRepositoryNameResponse>(
				urls.repositoryName(getApiUrlCreator(), oldCatalogName, catalogTitle),
			);
			// FetchService has already shown the server's error.
			if (!res.ok) return null;

			return await res.json();
		},
		[urls, catalogPropsStore, getApiUrlCreator],
	);

	const isRepositoryNameTaken = useCallback(
		async (group: string, repositoryName: string) => {
			const oldCatalogName = catalogPropsStore.getState().data.repositoryName;
			const res = await FetchService.fetch<CatalogRepositoryNameResponse>(
				groupPicker.checkRepositoryName(getApiUrlCreator(), oldCatalogName, group, repositoryName),
			);
			if (!res.ok) return null;

			const answer = await res.json();
			return "repositoryName" in answer ? answer.isRepositoryNameAlreadyExists : null;
		},
		[groupPicker, catalogPropsStore, getApiUrlCreator],
	);

	const publish = useCallback(async () => {
		if (isPublishing) return;
		setIsPublishing(true);
		try {
			const { title, name } = catalogPropsStore.getState().data;
			const catalogTitle = title?.trim() ?? "";
			const repositoryNameData = await getRepositoryName(catalogTitle || NEW_CATALOG_NAME);
			if (!repositoryNameData) return;

			const hasGroup = "repositoryName" in repositoryNameData;
			if (
				!hasGroup ||
				!catalogTitle ||
				!repositoryNameData.repositoryName ||
				repositoryNameData.isRepositoryNameAlreadyExists
			) {
				const id = ModalToOpenService.addModal<ComponentProps<typeof PublishNewCatalogModal>>(
					ModalToOpen.PublishNewCatalogModal,
					{
						initialCatalogTitle: catalogTitle,
						initialRepositoryName:
							!hasGroup && catalogTitle ? getRepositoryNameByTitle(catalogTitle) : name,
						onClose: () => ModalToOpenService.removeModal(id),
						connectStorage,
						askGroup: !hasGroup,
						groupPicker: groupPicker && { source: groupPicker.source, isRepositoryNameTaken },
					},
				);
				return;
			}

			await connectStorage(catalogTitle, repositoryNameData.repositoryName);
		} catch (error) {
			ErrorConfirmService.notify(error);
		} finally {
			setIsPublishing(false);
		}
	}, [catalogPropsStore, connectStorage, getRepositoryName, groupPicker, isPublishing, isRepositoryNameTaken]);

	return { publish, isPublishing };
};
