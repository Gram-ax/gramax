import { NEW_CATALOG_NAME, UNIQUE_NAME_SEPARATOR, UNIQUE_NAME_START_IDX } from "@app/config/const";
import { useRouter } from "@core/Api/useRouter";
import { CATALOG_TITLE_ALREADY_EXISTS, CATALOG_TITLE_CHECK_FAILED } from "@core/FileStructue/Catalog/catalogTitle";
import type ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import FetchService from "@core-ui/ApiServices/FetchService";
import Method from "@core-ui/ApiServices/Types/Method";
import MimeTypes from "@core-ui/ApiServices/Types/MimeTypes";
import type Url from "@core-ui/ApiServices/Types/Url";
import ModalToOpenService from "@core-ui/ContextServices/ModalToOpenService/ModalToOpenService";
import ModalToOpen from "@core-ui/ContextServices/ModalToOpenService/model/ModalsToOpen";
import { useGetApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import { useCatalogPropsStoreApi } from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";
import type { PublishNewCatalogModal } from "@ext/enterpriseCommon/components/PublishNewCatalogModal";
import { getRepositoryNameByTitle } from "@ext/enterpriseCommon/logic/Catalog/getRepositoryNameByTitle";
import {
	type CatalogRepositoryNameResponse,
	INIT_NEW_CATALOG_REPOSITORY_ALREADY_EXISTS,
	type InitNewCatalogResult,
	type PrepareNewCatalogResult,
} from "@ext/enterpriseCommon/logic/Catalog/InitNewCatalogResult";
import ErrorConfirmService from "@ext/errorHandlers/client/ErrorConfirmService";
import type GitSourceData from "@ext/git/core/model/GitSourceData.schema";
import { type ComponentProps, useCallback, useState } from "react";

// Older catalogs only have a name. Recognize the names assigned by the catalog creation form.
const isDefaultCatalogName = (name: string) => {
	if (name === NEW_CATALOG_NAME) return true;
	const prefix = `${NEW_CATALOG_NAME}${UNIQUE_NAME_SEPARATOR}`;
	if (!name.startsWith(prefix)) return false;
	const suffix = name.slice(prefix.length);
	const index = Number(suffix);
	return Number.isSafeInteger(index) && index >= UNIQUE_NAME_START_IDX && String(index) === suffix;
};

export interface PublishNewCatalogUrls {
	repositoryName: (apiUrlCreator: ApiUrlCreator, oldCatalogName: string, catalogTitle: string) => Url;
	checkRepositoryName: (
		apiUrlCreator: ApiUrlCreator,
		oldCatalogName: string,
		repositoryName: string,
		group?: string,
	) => Url;
	prepare: (
		apiUrlCreator: ApiUrlCreator,
		oldCatalogName: string,
		newCatalogTitle: string,
		newRepositoryName: string,
		group?: string,
	) => Url;
	init: (apiUrlCreator: ApiUrlCreator, oldCatalogName: string) => Url;
}

export const usePublishNewCatalog = (urls: PublishNewCatalogUrls, groupSource?: GitSourceData) => {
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

			const res = await FetchService.fetch<InitNewCatalogResult>(
				urls.init(apiUrlCreator, oldCatalogName),
				JSON.stringify(prepareResult.data),
				MimeTypes.json,
			);
			if (!res.ok) return;

			const result = await res.json();
			if (result.success === false) return result;
			catalogPropsStore.getState().update(result.catalogProps);
			await router.pushPath(result.catalogProps.link.pathname);
			return result;
		},
		[urls, catalogPropsStore, router, getApiUrlCreator],
	);

	const getRepositoryName = useCallback(
		async (catalogTitle: string, configuredRepositoryName?: string) => {
			const oldCatalogName = catalogPropsStore.getState().data.repositoryName;
			const api = getApiUrlCreator();
			const res = configuredRepositoryName
				? await FetchService.fetch<CatalogRepositoryNameResponse>(
						urls.checkRepositoryName(api, oldCatalogName, configuredRepositoryName),
						undefined,
						MimeTypes.json,
						Method.POST,
					)
				: await FetchService.fetch<CatalogRepositoryNameResponse>(
						urls.repositoryName(api, oldCatalogName, catalogTitle),
					);
			// FetchService has already shown the server's error.
			if (!res.ok) return null;

			return await res.json();
		},
		[urls, catalogPropsStore, getApiUrlCreator],
	);

	const isRepositoryNameAvailable = useCallback(
		async (repositoryName: string, group?: string) => {
			const oldCatalogName = catalogPropsStore.getState().data.repositoryName;
			const res = await FetchService.fetch<CatalogRepositoryNameResponse>(
				urls.checkRepositoryName(getApiUrlCreator(), oldCatalogName, repositoryName, group),
				undefined,
				MimeTypes.json,
				Method.POST,
				false,
			).catch(() => undefined);
			if (!res?.ok) return undefined;
			const answer = await res.json().catch(() => undefined);
			if (answer && "repositoryName" in answer && typeof answer.isRepositoryNameAlreadyExists === "boolean")
				return !answer.isRepositoryNameAlreadyExists;
		},
		[urls, catalogPropsStore, getApiUrlCreator],
	);

	const isCatalogTitleAvailable = useCallback(
		async (title: string) => {
			const { repositoryName } = catalogPropsStore.getState().data;
			const response = await FetchService.fetch<{ available: boolean | null }>(
				getApiUrlCreator().checkCatalogTitleAvailability(repositoryName),
				JSON.stringify({ title, publishing: true }),
				MimeTypes.json,
				Method.POST,
				false,
			).catch(() => undefined);
			if (!response?.ok) return undefined;
			return (await response.json().catch(() => undefined))?.available ?? undefined;
		},
		[catalogPropsStore, getApiUrlCreator],
	);

	const publish = useCallback(async () => {
		if (isPublishing) return;
		setIsPublishing(true);
		try {
			const { title, name } = catalogPropsStore.getState().data;
			const catalogTitle = title?.trim() ?? "";
			const configuredRepositoryName = name && !isDefaultCatalogName(name) ? name : undefined;
			const repositoryNameData = await getRepositoryName(
				catalogTitle || NEW_CATALOG_NAME,
				configuredRepositoryName,
			);
			if (!repositoryNameData) return;

			const hasGroup = "repositoryName" in repositoryNameData;
			const checkedName = hasGroup ? (configuredRepositoryName ?? repositoryNameData.repositoryName) : undefined;
			let initialRepositoryName =
				configuredRepositoryName ?? (!hasGroup && catalogTitle ? getRepositoryNameByTitle(catalogTitle) : name);
			let initialCatalogTitleAvailable: boolean | null | undefined;
			let initialRepositoryNameTaken = Boolean(
				configuredRepositoryName && hasGroup && repositoryNameData.isRepositoryNameAlreadyExists,
			);
			if (hasGroup && catalogTitle && checkedName && !repositoryNameData.isRepositoryNameAlreadyExists) {
				const result = await connectStorage(catalogTitle, checkedName);
				if (result?.success !== false) return;
				if (result.errorCode === CATALOG_TITLE_ALREADY_EXISTS) initialCatalogTitleAvailable = false;
				else if (result.errorCode === CATALOG_TITLE_CHECK_FAILED) initialCatalogTitleAvailable = null;
				else if (result.errorCode === INIT_NEW_CATALOG_REPOSITORY_ALREADY_EXISTS)
					initialRepositoryNameTaken = true;
				else return;
				initialRepositoryName = checkedName;
			} else if (catalogTitle) {
				initialCatalogTitleAvailable = await isCatalogTitleAvailable(catalogTitle);
			}

			const id = ModalToOpenService.addModal<ComponentProps<typeof PublishNewCatalogModal>>(
				ModalToOpen.PublishNewCatalogModal,
				{
					initialCatalogTitle: catalogTitle,
					initialRepositoryName,
					initialRepositoryNameTaken,
					hasConfiguredRepositoryName: Boolean(configuredRepositoryName),
					initialCatalogTitleAvailable,
					isCatalogTitleAvailable,
					onClose: () => ModalToOpenService.removeModal(id),
					connectStorage,
					askGroup: !hasGroup,
					groupSource,
					isRepositoryNameAvailable,
				},
			);
		} catch (error) {
			ErrorConfirmService.notify(error);
		} finally {
			setIsPublishing(false);
		}
	}, [
		catalogPropsStore,
		connectStorage,
		getRepositoryName,
		groupSource,
		isCatalogTitleAvailable,
		isPublishing,
		isRepositoryNameAvailable,
	]);

	return { publish, isPublishing };
};
