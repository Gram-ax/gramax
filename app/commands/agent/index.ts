import browserClick from "./browser/click";
import browserNavigate from "./browser/navigate";
import browserReadElement from "./browser/readElement";
import browserReadPage from "./browser/readPage";
import browserReveal from "./browser/reveal";
import browserScroll from "./browser/scroll";
import browserSetAllowed from "./browser/setBrowserAllowed";
import browserType from "./browser/type";
import docportalHealthcheck from "./docportal/healthcheck";
import messageQueuePush from "./message/queue/push";
import messageQueueRemove from "./message/queue/remove";
import messageRetry from "./message/retry";
import messageSend from "./message/send";
import secretsDelete from "./secrets/delete";
import secretsList from "./secrets/list";
import secretsSet from "./secrets/set";
import secretsUpdate from "./secrets/update";
import sessionAttachment from "./session/attachment";
import sessionCancel from "./session/cancel";
import sessionContext from "./session/context";
import createSession from "./session/create";
import sessionDelete from "./session/delete";
import sessionDeleteAttachment from "./session/deleteAttachment";
import sessionDraft from "./session/draft";
import sessionList from "./session/list";
import sessionMoveAttachments from "./session/moveAttachments";
import sessionRename from "./session/rename";
import sessionRestore from "./session/restore";
import sessionSaveDraft from "./session/saveDraft";
import sessionState from "./session/state";
import sessionUploadAttachment from "./session/uploadAttachment";
import skillsList from "./skills/list";

export default {
	session: {
		create: createSession,
		state: sessionState,
		attachment: sessionAttachment,
		uploadAttachment: sessionUploadAttachment,
		deleteAttachment: sessionDeleteAttachment,
		moveAttachments: sessionMoveAttachments,
		context: sessionContext,
		cancel: sessionCancel,
		delete: sessionDelete,
		list: sessionList,
		rename: sessionRename,
		restore: sessionRestore,
		draft: sessionDraft,
		saveDraft: sessionSaveDraft,
	},
	browser: {
		navigate: browserNavigate,
		readPage: browserReadPage,
		readElement: browserReadElement,
		click: browserClick,
		type: browserType,
		scroll: browserScroll,
		reveal: browserReveal,
		setAllowed: browserSetAllowed,
	},
	message: {
		send: messageSend,
		queue: {
			push: messageQueuePush,
			remove: messageQueueRemove,
		},
		retry: messageRetry,
	},
	docportal: {
		healthcheck: docportalHealthcheck,
	},
	skills: {
		list: skillsList,
	},
	secrets: {
		list: secretsList,
		set: secretsSet,
		update: secretsUpdate,
		delete: secretsDelete,
	},
};
