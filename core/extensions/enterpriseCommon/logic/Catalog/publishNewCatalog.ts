import type { CommandTree } from "@app/commands";
import type Application from "@app/types/Application";
import { initCatalogStorage } from "@app/utils/initCatalogStorage";
import isWorkspaceCatalogTitleTaken from "@app/utils/isWorkspaceCatalogTitleTaken";
import type Context from "@core/Context/Context";
import { CATALOG_TITLE_ALREADY_EXISTS, CATALOG_TITLE_CHECK_FAILED } from "@core/FileStructue/Catalog/catalogTitle";
import type GitSourceData from "@ext/git/core/model/GitSourceData.schema";
import type GitStorageData from "@ext/git/core/model/GitStorageData";
import CatalogExistsError from "@ext/storage/models/CatalogExistsError";
import assert from "assert";
import {
	INIT_NEW_CATALOG_REPOSITORY_ALREADY_EXISTS,
	type InitNewCatalogResult,
	type PreparedGitStorageData,
	type PrepareNewCatalogResult,
} from "./InitNewCatalogResult";
import RepositoryAlreadyExistsError from "./RepositoryAlreadyExistsError";

interface PublishScope {
	app: Application;
	commands: CommandTree;
	ctx: Context;
}

export const getLocalCatalogRepositoryNames = (app: Application, oldCatalogName: string): string[] =>
	Array.from(app.wm.current().getAllCatalogs().values())
		.filter((catalog) => catalog.name !== oldCatalogName)
		.map((catalog) => catalog.name);

export const validateNewCatalog = async ({
	app,
	ctx,
	oldCatalogName,
	newCatalogTitle,
	data,
}: Pick<PublishScope, "app" | "ctx"> & {
	oldCatalogName: string;
	newCatalogTitle: string;
	data: PreparedGitStorageData;
}): Promise<PrepareNewCatalogResult> => {
	const workspace = app.wm.current();
	const catalog = await workspace.getCatalog(oldCatalogName, ctx);
	assert(catalog, `Catalog not found: ${oldCatalogName}`);

	const titleTaken = await isWorkspaceCatalogTitleTaken(app, ctx, catalog.name, newCatalogTitle, true);
	if (titleTaken === undefined) return { success: false, errorCode: CATALOG_TITLE_CHECK_FAILED };
	if (titleTaken) return { success: false, errorCode: CATALOG_TITLE_ALREADY_EXISTS };

	return { success: true, data: { ...data, title: newCatalogTitle } };
};

export const initNewCatalog = async ({
	app,
	commands,
	ctx,
	oldCatalogName,
	data,
	source,
}: PublishScope & {
	oldCatalogName: string;
	data: PreparedGitStorageData;
	source: GitSourceData;
}): Promise<InitNewCatalogResult> => {
	if (!oldCatalogName) throw new Error("oldCatalogName is required");

	const { wm, sitePresenterFactory } = app;
	const workspace = wm.current();
	const catalog = await workspace.getCatalog(oldCatalogName, ctx);
	assert(catalog, `Catalog not found: ${oldCatalogName}`);

	const { name, group, title } = data;
	const storageData: GitStorageData = { name, group, source };
	try {
		await initCatalogStorage(app, { ctx, data: storageData, catalogName: oldCatalogName }, async () => {
			const newTitle = title ?? catalog.props.title;
			if (catalog.props.title === newTitle && oldCatalogName === name) return oldCatalogName;

			const catalogProps = await commands.catalog.updateProps.do({
				ctx,
				catalogName: oldCatalogName,
				props: { title: newTitle, url: name },
			});
			assert(catalogProps, `Catalog not found: ${oldCatalogName}`);
			return name;
		});
	} catch (error) {
		if (error instanceof RepositoryAlreadyExistsError || error instanceof CatalogExistsError)
			return { success: false, errorCode: INIT_NEW_CATALOG_REPOSITORY_ALREADY_EXISTS };
		throw error;
	}

	const currentCatalog = await workspace.getCatalog(name, ctx);
	assert(currentCatalog, `Catalog not found: ${name}`);
	return {
		success: true,
		catalogProps: await sitePresenterFactory.fromContext(ctx).serializeCatalogProps(currentCatalog),
	};
};
