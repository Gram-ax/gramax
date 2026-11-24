import addWorkspace from "./addWorkspace";
import checkEditWorkspace from "./checkEditWorkspace";
import cloneCatalogs from "./cloneCatalogs";
import gesVersion from "./gesVersion";
import getCatalogRepositoryName from "./getCatalogRepositoryName";
import initNewCatalog from "./initNewCatalog";
import logout from "./logout";
import modules from "./modules";
import notificationFilters from "./notifications/filters";
import getNotifications from "./notifications/get";
import notificationsHistory from "./notifications/history";
import markAllNotificationsRead from "./notifications/markAllRead";
import markNotificationsRead from "./notifications/markRead";
import readArticleNotifications from "./notifications/readArticle";
import resolveNotification from "./notifications/resolve";
import notificationsSummary from "./notifications/summary";
import updateNotifications from "./notifications/update";
import prepareNewCatalog from "./prepareNewCatalog";
import quiz from "./quiz";
import refreshAvailableCatalogs from "./refreshAvailableCatalogs";
import refreshWorkspace from "./refreshWorkspace";
import removeFromSpace from "./removeFromSpace";
import saveSections from "./saveSections";
import setGesUrl from "./setGesUrl";

const enterprise = {
	addWorkspace,
	cloneCatalogs,
	gesVersion,
	getCatalogRepositoryName,
	initNewCatalog,
	prepareNewCatalog,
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
		summary: notificationsSummary,
		history: notificationsHistory,
		filters: notificationFilters,
		markRead: markNotificationsRead,
		markAllRead: markAllNotificationsRead,
		readArticle: readArticleNotifications,
		resolve: resolveNotification,
	},
};

export default enterprise;
