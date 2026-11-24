import type { UnsubscribeToken } from "@core/Event/EventEmitter";
import type { EventHandlerCollection } from "@core/Event/EventHandlerProvider";
import Path from "@core/FileProvider/Path/Path";
import RouterPathProvider from "@core/RouterPath/RouterPathProvider";
import type { GesCloudManager } from "@ext/enterprise-cloud/GesCloudManager";
import { needsGesCloudWorkspaceInit } from "@ext/enterprise-cloud/utils/needsGesCloudWorkspaceInit";
import type WorkspaceManager from "@ext/workspace/WorkspaceManager";
import { expandShortEditorPath, isShortEditorPath, shortenEditorPath } from "./shortEditorPath";
import { showGesRequiredModal } from "./showGesRequiredModal";

export default class EnterpriseRouterPathEvents implements EventHandlerCollection {
	private _tokens: UnsubscribeToken[] = [];

	constructor(
		private _workspaceManager?: WorkspaceManager,
		private _gesCloudManager?: GesCloudManager,
	) {}

	mount(): void {
		if (this._tokens.length) return;
		this._tokens = [
			RouterPathProvider.events.on("parse-path", ({ segments, mutable }) => {
				if (isShortEditorPath(segments))
					mutable.data = RouterPathProvider.parseEditorPath(expandShortEditorPath(segments));
			}),
			RouterPathProvider.events.on("is-editor-path", ({ segments, mutable }) => {
				const offset = segments[0] === "public" ? 1 : 0;
				if (isShortEditorPath(segments) || segments[offset + 4] === "-") mutable.value = true;
			}),
			RouterPathProvider.events.on("generate-path", ({ data, mutable }) => {
				if (!data.sourceName && data.group && data.repo) mutable.path = shortenEditorPath(mutable.path);
			}),
			RouterPathProvider.events.on("unresolved-path", ({ path, mutable }) => {
				if (this._isGesCloudWorkspaceInitPending()) {
					mutable.handled = true;
					mutable.skipRedirect = true;
					return;
				}

				const segments = RouterPathProvider.parseItemLogicPath(new Path(path)).fullPath;
				const config = this._workspaceManager?.maybeCurrent()?.yaml().inner();
				const isManagedWorkspace = config?.enterprise?.gesUrl || config?.enterpriseCloud?.url;
				if (!isShortEditorPath(segments) || isManagedWorkspace) return;

				const gesWorkspaces = (this._workspaceManager?.workspaces?.() ?? []).filter(
					(workspace) => workspace.enterprise?.gesUrl || workspace.enterpriseCloud?.url,
				);
				if (gesWorkspaces.length === 1) {
					mutable.handled = true;
					mutable.skipRedirect = true;
					void this._workspaceManager
						?.setWorkspace(gesWorkspaces[0].path)
						.then(() => window.location.reload());
					return;
				}

				mutable.handled = true;
				showGesRequiredModal();
			}),
		];
	}

	private _isGesCloudWorkspaceInitPending(): boolean {
		if (!this._workspaceManager || !this._gesCloudManager) return false;
		return needsGesCloudWorkspaceInit(
			Boolean(this._gesCloudManager.isEnabled()),
			this._workspaceManager.workspaces(),
		);
	}

	unmount(): void {
		this._tokens.forEach((token) => RouterPathProvider.events.off(token));
		this._tokens = [];
	}
}
