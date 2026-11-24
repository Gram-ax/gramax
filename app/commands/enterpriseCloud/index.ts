import logout from "@app/commands/enterpriseCloud/logout";
import addWorkspace from "./addWorkspace";
import clearWorkspace from "./clearWorkspace";
import disableCloud from "./disableCloud";
import enableCloud from "./enableCloud";
import getCatalogRepositoryName from "./getCatalogRepositoryName";
import getUnpublishedCatalogs from "./getUnpublishedCatalogs";
import initNewCatalog from "./initNewCatalog";
import loadWidget from "./loadWidget";
import prepareNewCatalog from "./prepareNewCatalog";
import saveSections from "./saveSections";
import setGesCloudUrl from "./setGesCloudUrl";
import switchOrganization from "./switchOrganization";
import syncWorkspace from "./syncWorkspace";

const enterpriseCloud = {
	loadWidget,
	addWorkspace,
	getCatalogRepositoryName,
	getUnpublishedCatalogs,
	prepareNewCatalog,
	initNewCatalog,
	disableCloud,
	enableCloud,
	logout,
	clearWorkspace,
	saveSections,
	setGesCloudUrl,
	switchOrganization,
	syncWorkspace,
};

export default enterpriseCloud;
