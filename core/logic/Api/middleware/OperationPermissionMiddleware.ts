import { isServerMode } from "@app/resolveModule/env";
import type Query from "@core/Api/Query";
import type { OperationState } from "@core/Operations/Operation";
import t from "@ext/localization/locale/translate";
import { configureCatalogPermission, configureWorkspacePermission } from "@ext/security/logic/Permission/Permissions";
import type User from "@ext/security/logic/User/User";
import type ApiRequest from "../ApiRequest";
import type ApiResponse from "../ApiResponse";
import { apiUtils } from "../apiUtils";
import Middleware from "./Middleware";
import { getQueryParam } from "./utils";

/** `catalogSubject`: the workspace and the catalog an operation works for. Anything else is the workspace's own. */
const parseSubject = (subject: string): { workspacePath: string; catalogName: string | null } | null => {
	try {
		const [workspacePath, catalogName] = JSON.parse(subject) as unknown[];
		if (typeof workspacePath !== "string") return null;
		return { workspacePath, catalogName: typeof catalogName === "string" ? catalogName : null };
	} catch {
		return null;
	}
};

/**
 * Lets a user act on the operation named by the query parameter `id` (a clone, a recovery, a publish) only when
 * they may configure the catalog it works for, or the whole workspace. A server serves one registry to all of
 * its users, so the id alone must not be enough. An id nothing answers to is passed on: it cancels nothing.
 */
export class OperationPermissionMiddleware extends Middleware {
	async Process(req: ApiRequest, res: ApiResponse): Promise<void> {
		if (!isServerMode()) return this._next.Process(req, res);

		const operation = this._app.operations.get(getQueryParam(req.query.id));
		if (!operation) return this._next.Process(req, res);

		const ctx = await this._app.contextFactory.fromNode({ req, res, query: req.query as Query });
		if (!this._allows(ctx.user, operation))
			return apiUtils.sendRefusal(res, t("app.error.no-permission", ctx.ui), 403);
		return this._next.Process(req, res);
	}

	private _allows(user: User, operation: OperationState): boolean {
		const subject = parseSubject(operation.subject);
		const workspacePath = subject?.workspacePath ?? this._app.wm.current().path();
		if (user.workspacePermission.enough(workspacePath, configureWorkspacePermission)) return true;
		return !!subject?.catalogName && user.catalogPermission.enough(subject.catalogName, configureCatalogPermission);
	}
}
