import addWorkspace from "./addWorkspace";
import checkEditWorkspace from "./checkEditWorkspace";
import cloneCatalogs from "./cloneCatalogs";
import logout from "./logout";
import modules from "./modules";
import getNotifications from "./notifications/get";
import updateNotifications from "./notifications/update";
import quiz from "./quiz";
import refreshAvailableCatalogs from "./refreshAvailableCatalogs";
import refreshWorkspace from "./refreshWorkspace";
import removeFromSpace from "./removeFromSpace";
import saveSections from "./saveSections";
import setGesUrl from "./setGesUrl";

const enterprise = {
	addWorkspace,
	cloneCatalogs,
	logout,
	checkEditWorkspace,
	quiz,
	modules,
	refreshAvailableCatalogs,
	refreshWorkspace,
	removeFromSpace,
	saveSections,
	setGesUrl,
	notifications: {
		get: getNotifications,
		update: updateNotifications,
	},
};

export default enterprise;
