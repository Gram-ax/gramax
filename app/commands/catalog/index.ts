import language from "@app/commands/catalog/language";
import logo from "@app/commands/catalog/logo";
import getViewRenderData from "@app/commands/catalog/properties/getViewRenderData";
import checkTitleAvailability from "./checkTitleAvailability";
import getUploadStatus from "./cloud/getUploadStatus";
import upload from "./cloud/upload";
import create from "./create";
import getBrotherFileNames from "./getBrotherFileNames";
import getNameAfterMove from "./getNameAfterMove";
import getProps from "./getProps";
import getSettingsChanges from "./getSettingsChanges";
import links from "./links";
import move from "./move";
import reformat from "./reformat";
import remove from "./remove";
import setSyntax from "./setSyntax";
import updateNavigation from "./updateNavigation";
import updateProps from "./updateProps";
import views from "./views";

const catalog = {
	logo,
	cloud: {
		upload,
		getUploadStatus,
	},
	views,
	links,
	create,
	remove,
	getBrotherFileNames,
	checkTitleAvailability,
	getViewRenderData,
	updateNavigation,
	getNameAfterMove,
	move,
	updateProps,
	language,
	setSyntax,
	reformat,
	getProps,
	getSettingsChanges,
};

export default catalog;
