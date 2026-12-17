import type Application from "@app/types/Application";
import {
	GesEventsSocket,
	INVALIDATE_EVENT,
	type InvalidationScope,
} from "@ext/enterprise/events/socket/GesEventsSocket";
import { Level, traced } from "@ext/loggers/opentelemetry";
import ServerAuthManager from "@ext/security/logic/ServerAuthManager";

// A portal keeps rights and workspace settings per process: each replica must drop its own on a GES change.
const subscribeServerToGesEvents = (app: Application, serviceToken: string | undefined): void => {
	const gesUrl = app.em.getConfig().gesUrl;
	if (!gesUrl || !serviceToken) return;

	const events = new GesEventsSocket();
	events.on(INVALIDATE_EVENT, (data) => {
		const scopes = data as InvalidationScope[];
		const am = app.amp.current();
		if (scopes.includes("permissions") && am instanceof ServerAuthManager) am.invalidateEnterpriseInfo();
		if (scopes.includes("workspace"))
			void traced("ges-invalidation-workspace", { level: Level.Commands }, () =>
				app.wm.current().config(true),
			).catch(() => {});
	});
	events.connectAsService(gesUrl, serviceToken);
};

export default subscribeServerToGesEvents;
