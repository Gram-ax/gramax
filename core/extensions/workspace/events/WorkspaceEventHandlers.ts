import type { AppConfig } from "@app/config/AppConfig";
import type { EventHandlerCollection } from "@core/Event/EventHandlerProvider";
import EventHandlerProvider from "@core/Event/EventHandlerProvider";
import ManagedStoragePathnameResolver from "@ext/enterprise/pathname/ManagedStoragePathnameResolver";
import RepositoryHealthcheckHandler from "@ext/git/core/Repository/events/RepositoryHealthcheckHandler";
import type RepositoryProvider from "@ext/git/core/Repository/RepositoryProvider";
import ScopedCatalogsResolver from "@ext/git/core/ScopedCatalogs/events/ScopedCatalogsResolver";
import WorkspaceCheckIsCatalogCloning from "@ext/storage/events/WorkspaceCheckIsCatalogCloning";
import CatalogVersionResolver from "@ext/versioning/events/CatalogVersionResolver";
import WebhookPeerNotifier from "@ext/workspace/events/WebhookPeerNotifier";
import type { Workspace } from "@ext/workspace/Workspace";
import { WorkspaceToolsHandler } from "@ext/workspaceTools";

export default class WorkspaceEventHandlers extends EventHandlerProvider {
	constructor(workspace: Workspace, rp: RepositoryProvider, events: EventHandlerCollection[], appConfig: AppConfig) {
		super();
		this._handlers = [
			new ManagedStoragePathnameResolver(workspace),
			new CatalogVersionResolver(workspace, appConfig, rp.cache),
			new ScopedCatalogsResolver(workspace, rp),
			new RepositoryHealthcheckHandler(workspace, rp),
			new WebhookPeerNotifier(workspace),
			...(events ?? []),
			new WorkspaceToolsHandler(workspace), // workspace-tools seam
			// Last: on-entries-read runs in order, and clones are revived for the set the other handlers left.
			new WorkspaceCheckIsCatalogCloning(workspace, rp),
		];
	}
}
