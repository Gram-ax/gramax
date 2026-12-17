import { getExecutingEnvironment } from "@app/resolveModule/env";
import { parserQuery } from "@core/Api/Query";
import type { UnsubscribeToken } from "@core/Event/EventEmitter";
import type { EventHandlerCollection } from "@core/Event/EventHandlerProvider";
import Path from "@core/FileProvider/Path/Path";
import { getManagedStorageDomain } from "@core/RouterPath/logic/getPageDataByPathname";
import RouterPathProvider, { type UnresolvedPathMutable } from "@core/RouterPath/RouterPathProvider";
import { getGesSignInUrl } from "@ext/enterprise/components/SingInOut/utils/getGesSignInUrl";
import type EnterpriseManager from "@ext/enterprise/EnterpriseManager";
import { findGesWorkspace } from "@ext/enterprise/utils/findGesWorkspace";
import type { GesCloudManager } from "@ext/enterprise-cloud/GesCloudManager";
import { needsGesCloudWorkspaceInit } from "@ext/enterprise-cloud/utils/needsGesCloudWorkspaceInit";
import type { ClientWorkspaceConfig } from "@ext/workspace/WorkspaceConfig";
import type WorkspaceManager from "@ext/workspace/WorkspaceManager";
import { expandShortEditorPath, isShortEditorPath, shortenEditorPath } from "./shortEditorPath";
import { rememberSignInAttempt, takeSignInAttempt } from "./shortLinkSignInAttempt";
import { showGesRequiredModal } from "./showGesRequiredModal";

// useEnterpriseTokenHandler keeps oneTimeCode in the URL until the GES workspace is created
const isGesSignInReturn = () => Boolean(parserQuery(window.location.search).oneTimeCode);

export default class EnterpriseRouterPathEvents implements EventHandlerCollection {
	private _tokens: UnsubscribeToken[] = [];

	constructor(
		private _workspaceManager: WorkspaceManager,
		private _gesCloudManager: GesCloudManager,
		private _enterpriseManager: EnterpriseManager,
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
				if (data.sourceName || !data.group || !data.repo) return;
				const shortPath = shortenEditorPath(mutable.path);
				if (isShortEditorPath(shortPath.value.split("/"))) {
					mutable.path = shortPath;
					return;
				}
				// Only a catalog named after its repository reads back from the short form: a catalog version
				// (`repo:branch`) or a commit (`repo:commit-…`) needs the host of the managed storage back.
				const sourceName = getManagedStorageDomain(this._workspaceManager?.maybeCurrent()?.yaml().inner());
				if (sourceName) mutable.path = RouterPathProvider.getPathname({ ...data, sourceName });
			}),
			RouterPathProvider.events.on("unresolved-path", ({ path, mutable }) => {
				if (this._isGesCloudWorkspaceInitPending()) {
					mutable.handled = true;
					mutable.skipRedirect = true;
					return;
				}

				if (!this._isUnmanagedShortLink(path)) return;

				const gesUrl = this._enterpriseManager.getConfig().gesUrl;
				const workspace = this._findTargetWorkspace(gesUrl);
				if (workspace) return this._openInWorkspace(workspace, mutable);
				if (gesUrl && getExecutingEnvironment() === "web") return this._signIn(gesUrl, path, mutable);

				mutable.handled = true;
				showGesRequiredModal();
			}),
		];
	}

	private _isUnmanagedShortLink(path: string): boolean {
		const segments = RouterPathProvider.parseItemLogicPath(new Path(path)).fullPath;
		const config = this._workspaceManager.maybeCurrent()?.yaml().inner();
		return isShortEditorPath(segments) && !config?.enterprise?.gesUrl && !config?.enterpriseCloud?.url;
	}

	private _findTargetWorkspace(gesUrl: string | undefined): ClientWorkspaceConfig | undefined {
		const workspaces = this._workspaceManager.workspaces();
		if (gesUrl) return findGesWorkspace(workspaces, gesUrl);
		const managed = workspaces.filter(
			(workspace) => workspace.enterprise?.gesUrl || workspace.enterpriseCloud?.url,
		);
		return managed.length === 1 ? managed[0] : undefined;
	}

	private _openInWorkspace(workspace: ClientWorkspaceConfig, mutable: UnresolvedPathMutable): void {
		mutable.handled = true;
		mutable.skipRedirect = true;
		void this._workspaceManager.setWorkspace(workspace.path).then(() => window.location.reload());
	}

	private _signIn(gesUrl: string, path: string, mutable: UnresolvedPathMutable): void {
		mutable.handled = true;
		const attempted = takeSignInAttempt(path);
		if (isGesSignInReturn()) {
			mutable.skipRedirect = true;
			return;
		}
		if (attempted || !rememberSignInAttempt(path)) return;
		mutable.skipRedirect = true;
		window.location.replace(getGesSignInUrl(gesUrl, true));
	}

	private _isGesCloudWorkspaceInitPending(): boolean {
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
