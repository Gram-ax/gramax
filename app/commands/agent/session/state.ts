import { ResponseKind } from "@app/types/ResponseKind";
import type Context from "@core/Context/Context";
import Path from "@core/FileProvider/Path/Path";
import type { AgentBrowserSessionMeta } from "@ext/agent/browser/browserHost";
import type { AgentEvent } from "@ext/agent/core/events";
import type { AgentUsage, QueuedAgentMessageView } from "@ext/agent/core/session";
import type { SelectedModel } from "@ext/agent/llm/agentLlmModel";
import type { ProviderItemProps } from "@ext/articleProvider/models/types";
import type { ItemLink } from "@ext/navigation/NavigationLinks";
import { Command } from "../../../types/Command";

const sessionState: Command<
	{ ctx: Context; sessionId: string; openCatalogName: string | null; openItemPath: string | null },
	| {
			id: string;
			title: string;
			openCatalogName: string | null;
			openItemPath: string | null;
			cancelled: boolean;
			processing: boolean;
			lastError: string | null;
			lastUsedModel: SelectedModel | null;
			browserAllowed: boolean;
			events: AgentEvent[];
			queue: QueuedAgentMessageView[];
			usage: AgentUsage;
			itemLinks: ItemLink[] | null;
			skills: ProviderItemProps[] | null;
			browser: AgentBrowserSessionMeta;
	  }
	| { id: string; error: "session_not_found" }
> = Command.create({
	path: "agent/session/state",

	kind: ResponseKind.json,

	async do({ ctx, sessionId, openItemPath, openCatalogName }) {
		const s = this._app.agentManager.sessions.get(sessionId);
		// Sessions live in memory, so one that is gone is an expected answer for a client that still polls it.
		if (!s) return { id: sessionId, error: "session_not_found" };
		s.openCatalogName = openCatalogName;
		s.openItemPath = openItemPath;

		let itemLinks: ItemLink[] | null = null;
		let skills: ProviderItemProps[] | null = null;
		if (s.catalogMutated && openCatalogName) {
			const catalog = await this._app.wm.current().getContextlessCatalog(openCatalogName);
			if (catalog) {
				itemLinks = await this._app.sitePresenterFactory
					.fromContext(ctx)
					.getCatalogNav(catalog, openItemPath ? catalog.basePath.join(new Path(openItemPath)).value : "");
				skills = await catalog.customProviders.agentResourcesProvider.getItems<ProviderItemProps>();
				s.catalogMutated = false;
			}
		}

		return {
			id: s.id,
			title: s.title,
			openCatalogName: s.openCatalogName,
			openItemPath: s.openItemPath,
			cancelled: s.cancelled,
			processing: s.processing,
			lastError: s.lastError,
			lastUsedModel: s.lastUsedModel,
			browserAllowed: this._app.agentManager.sessions.resolveBrowserAllowed(s),
			events: [...s.events],
			queue: s.queue.map(({ id, text, attachments, quote, pushed, ts }) => ({
				id,
				text,
				attachments,
				quote,
				pushed,
				ts,
			})),
			usage: { ...s.usage },
			itemLinks,
			skills,
			browser: s.browser,
		};
	},

	params(ctx, q) {
		return {
			ctx,
			sessionId: String(q.sessionId ?? ""),
			openCatalogName: q.openCatalogName ? String(q.openCatalogName) : null,
			openItemPath: q.openItemPath ? String(q.openItemPath) : null,
		};
	},
});

export default sessionState;
