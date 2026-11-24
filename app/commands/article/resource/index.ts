import copy from "./copy";
import createFromPath from "./createFromPath";
import get from "./get";
import getByPath from "./getByPath";
import getPath from "./getPath";
import getPathByCatalogPath from "./getPathByCatalogPath";
import getAllRefFiles from "./openApi/getAllRefFiles";
import remember from "./remember";
import removeResource from "./remove";
import restore from "./restore";
import set from "./set";

export default {
	get,
	set,
	getByPath,
	createFromPath,
	removeResource,
	copy,
	remember,
	restore,
	getPath,
	getPathByCatalogPath,

	openapi: {
		getAllRefFiles,
	},
};
