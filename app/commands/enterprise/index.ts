import addWorkspace from "./addWorkspace";
import checkEditWorkspace from "./checkEditWorkspace";
import cloneCatalogs from "./cloneCatalogs";
import feedback from "./feedback";
import gesVersion from "./gesVersion";
import getCatalogRepositoryName from "./getCatalogRepositoryName";
import initNewCatalog from "./initNewCatalog";
import logout from "./logout";
import modules from "./modules";
import broadcastArticles from "./notifications/broadcast/articles";
import broadcastAvailability from "./notifications/broadcast/availability";
import broadcastCatalogs from "./notifications/broadcast/catalogs";
import broadcastGroups from "./notifications/broadcast/groups";
import previewBroadcast from "./notifications/broadcast/preview";
import sendBroadcast from "./notifications/broadcast/send";
import broadcastStatus from "./notifications/broadcast/status";
import broadcastUsers from "./notifications/broadcast/users";
import channels from "./notifications/channels";
import notificationFilters from "./notifications/filters";
import getNotifications from "./notifications/get";
import notificationsHistory from "./notifications/history";
import markAllNotificationsRead from "./notifications/markAllRead";
import markNotificationsRead from "./notifications/markRead";
import readArticleNotifications from "./notifications/readArticle";
import resolveNotification from "./notifications/resolve";
import subscriptions from "./notifications/subscriptions";
import notificationsSummary from "./notifications/summary";
import updateNotifications from "./notifications/update";
import prepareNewCatalog from "./prepareNewCatalog";
import quiz from "./quiz";
import refreshAvailableCatalogs from "./refreshAvailableCatalogs";
import refreshPermissions from "./refreshPermissions";
import refreshWorkspace from "./refreshWorkspace";
import removeFromSpace from "./removeFromSpace";
import saveSections from "./saveSections";
import setGesUrl from "./setGesUrl";

const enterprise = {
	addWorkspace,
	cloneCatalogs,
	feedback,
	gesVersion,
	getCatalogRepositoryName,
	initNewCatalog,
	prepareNewCatalog,
	logout,
	checkEditWorkspace,
	quiz,
	modules,
	refreshAvailableCatalogs,
	refreshPermissions,
	refreshWorkspace,
	removeFromSpace,
	saveSections,
	setGesUrl,
	notifications: {
		subscriptions,
		get: getNotifications,
		update: updateNotifications,
		channels,
		summary: notificationsSummary,
		history: notificationsHistory,
		filters: notificationFilters,
		markRead: markNotificationsRead,
		markAllRead: markAllNotificationsRead,
		readArticle: readArticleNotifications,
		resolve: resolveNotification,
		broadcast: {
			catalogs: broadcastCatalogs,
			availability: broadcastAvailability,
			groups: broadcastGroups,
			users: broadcastUsers,
			articles: broadcastArticles,
			preview: previewBroadcast,
			send: sendBroadcast,
			status: broadcastStatus,
		},
	},
};

export default enterprise;
