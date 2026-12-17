import type { CATALOG_TITLE_ALREADY_EXISTS, CATALOG_TITLE_CHECK_FAILED } from "@core/FileStructue/Catalog/catalogTitle";
import type { ClientCatalogProps } from "@core/SitePresenter/SitePresenter";
import type GitStorageData from "@ext/git/core/model/GitStorageData";

export const INIT_NEW_CATALOG_REPOSITORY_ALREADY_EXISTS = "REPOSITORY_ALREADY_EXISTS" as const;

export const INIT_NEW_CATALOG_NO_DEFAULT_GROUP = "NO_DEFAULT_GROUP" as const;

export type PreparedGitStorageData = Pick<GitStorageData, "name" | "group"> & { title?: string };

export type InitNewCatalogResult =
	| { success: true; catalogProps: ClientCatalogProps }
	| { success: false; errorCode: typeof INIT_NEW_CATALOG_REPOSITORY_ALREADY_EXISTS };

export type PrepareNewCatalogResult =
	| { success: true; data: PreparedGitStorageData }
	| {
			success: false;
			errorCode:
				| typeof INIT_NEW_CATALOG_REPOSITORY_ALREADY_EXISTS
				| typeof CATALOG_TITLE_ALREADY_EXISTS
				| typeof CATALOG_TITLE_CHECK_FAILED
				| typeof INIT_NEW_CATALOG_NO_DEFAULT_GROUP;
	  };

export type CatalogRepositoryNameResponse =
	| { group: null }
	| { group?: string; repositoryName: string; isRepositoryNameAlreadyExists: boolean };
