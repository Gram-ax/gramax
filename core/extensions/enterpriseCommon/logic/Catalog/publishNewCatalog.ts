import type { CommandTree } from "@app/commands";
import type Application from "@app/types/Application";
import type Context from "@core/Context/Context";
import type GitSourceData from "@ext/git/core/model/GitSourceData.schema";
import type GitStorageData from "@ext/git/core/model/GitStorageData";
import assert from "assert";
import type { InitNewCatalogResult, PreparedGitStorageData, PrepareNewCatalogResult } from "./InitNewCatalogResult";

interface PublishScope {
	app: Application;
	commands: CommandTree;
	ctx: Context;
}

export const getLocalCatalogRepositoryNames = (app: Application, oldCatalogName: string): string[] =>
	Array.from(app.wm.current().getAllCatalogs().values())
		.filter((catalog) => catalog.name !== oldCatalogName)
		.map((catalog) => catalog.name);

export const renameNewCatalog = async ({
	app,
	commands,
	ctx,
	oldCatalogName,
	newCatalogTitle,
	newRepositoryName,
	data,
}: PublishScope & {
	oldCatalogName: string;
	newCatalogTitle: string;
	newRepositoryName: string;
	data: PreparedGitStorageData;
}): Promise<Extract<PrepareNewCatalogResult, { success: true }>> => {
	const catalog = await app.wm.current().getCatalog(oldCatalogName, ctx);
	assert(catalog, `Catalog not found: ${oldCatalogName}`);

	if (catalog.props.title !== newCatalogTitle || oldCatalogName !== newRepositoryName) {
		const catalogProps = await commands.catalog.updateProps.do({
			ctx,
			catalogName: oldCatalogName,
			props: { title: newCatalogTitle, url: newRepositoryName },
		});
		assert(catalogProps, `Catalog not found: ${oldCatalogName}`);
		return { success: true, catalogProps, data };
	}

	return {
		success: true,
		catalogProps: await app.sitePresenterFactory.fromContext(ctx).serializeCatalogProps(catalog),
		data,
	};
};

export const initNewCatalog = async ({
	app,
	commands,
	ctx,
	repositoryName,
	data,
	source,
}: PublishScope & {
	repositoryName: string;
	data: PreparedGitStorageData;
	source: GitSourceData;
}): Promise<InitNewCatalogResult> => {
	if (!repositoryName) throw new Error("repositoryName is required");

	const { wm, sitePresenterFactory } = app;
	const catalog = await wm.current().getCatalog(repositoryName, ctx);
	assert(catalog, `Catalog not found: ${repositoryName}`);

	const storageData: GitStorageData = { ...data, source };
	await commands.versionControl.init.do({ ctx, data: storageData, catalogName: repositoryName });

	const currentCatalog = await wm.current().getCatalog(repositoryName, ctx);
	return {
		success: true,
		catalogProps: await sitePresenterFactory.fromContext(ctx).serializeCatalogProps(currentCatalog),
	};
};
