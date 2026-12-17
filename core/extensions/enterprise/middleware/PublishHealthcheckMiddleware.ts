import type ApiRequest from "@core/Api/ApiRequest";
import type ApiResponse from "@core/Api/ApiResponse";
import Middleware from "@core/Api/middleware/Middleware";
import { buildContext, getQueryParam, parseBody } from "@core/Api/middleware/utils";
import type Context from "@core/Context/Context";
import type { Catalog } from "@core/FileStructue/Catalog/Catalog";
import { getWorkspaceGesUrl } from "@ext/enterprise/utils/getWorkspaceEnterpriseConfig";
import { getMainBranch } from "@ext/enterprise/utils/mainBranch";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import { conflictsWithPath } from "@ext/git/core/GitConflict/logic/conflictSiblingPath";
import { getStateConflictPaths } from "@ext/git/core/GitConflict/logic/stateConflictFiles";
import { PublishHealthcheckCode, type PublishHealthcheckResult } from "@ext/git/core/GitPublish/PublishHealthcheck";
import { findBlockingArticles, resolveErrorCheckLevels } from "@ext/healthcheck/logic/errorCheckLevels";
import runHealthcheck from "@ext/healthcheck/logic/runHealthcheck";
import t from "@ext/localization/locale/translate";
import { editCatalogContentPermission } from "@ext/security/logic/Permission/Permissions";
import type { WorkspaceConfig } from "@ext/workspace/WorkspaceConfig";
import checkPublishHealth from "../../git/core/GitPublish/logic/checkPublishHealth";

const publishesAroundConflicts = async (healthcheck: PublishHealthcheckResult, body: unknown, catalog: Catalog) => {
	const filePaths = (body as { filePaths?: string[] } | undefined)?.filePaths;
	if (!healthcheck.canPublishAround || !filePaths?.length) return false;
	const conflicted = new Set(
		healthcheck.conflicts !== undefined
			? healthcheck.conflicts.map((conflict) => conflict.path)
			: getStateConflictPaths((await catalog.repo.getState?.())?.inner),
	);
	return filePaths.every((path) => !conflictsWithPath(path, conflicted));
};

export default class PublishHealthcheckMiddleware extends Middleware {
	async Process(req: ApiRequest, res: ApiResponse): Promise<void> {
		const catalogName = getQueryParam(req.query?.catalogName);
		if (!catalogName) return this._next.Process(req, res);

		const workspace = this._app.wm.current();
		const catalog = await workspace.getContextlessCatalog(catalogName);
		if (!catalog) return this._next.Process(req, res);

		const workspaceConfig = await workspace.config();
		const gesUrl = getWorkspaceGesUrl(workspaceConfig);

		const ctx = await buildContext(this._app, req, res);
		const healthcheck = await checkPublishHealth(this._app, ctx, catalog, gesUrl);
		if (
			(healthcheck.code === PublishHealthcheckCode.HasGitConflicts ||
				healthcheck.code === PublishHealthcheckCode.HasUnresolvedArticleConflicts) &&
			!(await publishesAroundConflicts(healthcheck, parseBody(req.body), catalog))
		) {
			throw new DefaultError(t("git.publish.error.has-conflicts-description"));
		}

		if (!gesUrl) {
			await this._assertNoErrors(req, ctx, catalogName, workspaceConfig);
			return this._next.Process(req, res);
		}

		if (healthcheck.code === PublishHealthcheckCode.PermissionsUnavailable) {
			// Middlewares run outside `withContext`, so `t()` yields the server language: send keys.
			throw new DefaultError(t("git.publish.error.permissions-unavailable"), healthcheck.cause, {
				titleTemplate: { key: "git.publish.error.permissions-unavailable-title", values: {} },
			});
		}
		if (healthcheck.code === PublishHealthcheckCode.ProtectedBranch) {
			// Only the main branch is ever protected.
			const values = { branch: getMainBranch(ctx.user, catalog) };
			throw new DefaultError(
				t("git.publish.error.protected-branch-description", values),
				undefined,
				{
					messageTemplate: { key: "git.publish.error.protected-branch-description", values },
					titleTemplate: { key: "git.publish.error.protected-branch", values: {} },
				},
				true,
			);
		}
		if (
			ctx.user.type === "enterprise" &&
			!ctx.user.catalogPermission.enough(catalogName, editCatalogContentPermission)
		) {
			throw new DefaultError(t("git.publish.error.no-permission"), null, {
				titleTemplate: { key: "git.publish.error.no-permission-title", values: {} },
			});
		}

		await this._assertNoErrors(req, ctx, catalogName, workspaceConfig);
		return this._next.Process(req, res);
	}

	/**
	 * After the branch and permission checks: a user who cannot publish here learns that first. The publish panel
	 * blocks on errors too, but its check may time out or answer late.
	 */
	private async _assertNoErrors(req: ApiRequest, ctx: Context, catalogName: string, config: WorkspaceConfig) {
		if (!Object.values(resolveErrorCheckLevels(config.errorCheck)).includes("error")) return;
		const { filePaths } = (parseBody(req.body) ?? {}) as { filePaths?: unknown };
		if (!Array.isArray(filePaths) || !filePaths.length) return;
		const catalog = await this._app.wm.current().getCatalog(catalogName, ctx);
		const { errors, levels } = await runHealthcheck(this._app, ctx, catalog, filePaths);
		const blocking = findBlockingArticles(errors, levels);
		if (!blocking.length) return;
		const values = { articles: blocking.join(", ") };
		throw new DefaultError(t("git.publish.error.check-errors-description", values), undefined, {
			messageTemplate: { key: "git.publish.error.check-errors-description", values },
			titleTemplate: { key: "git.publish.error.check-errors", values: {} },
		});
	}
}
