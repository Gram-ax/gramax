import type Application from "@app/types/Application";
import type Context from "@core/Context/Context";
import Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import { broadcastBranchOf } from "@ext/enterprise/notifications/broadcast/broadcastBranchOf";
import { gitBlobOid } from "@ext/enterprise/notifications/broadcast/gitBlobOid";
import type { BroadcastArticle, BroadcastDraft, BroadcastRequest } from "@ext/enterprise/notifications/broadcast/types";
import { catalogOf } from "@ext/enterprise/notifications/logic/catalogOf";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import t from "@ext/localization/locale/translate";

export type ResolvedBroadcast = {
	draft: BroadcastDraft;
	refPaths: Map<string, string>;
};

export const resolveBroadcast = async (
	app: Application,
	ctx: Context,
	request: BroadcastRequest,
): Promise<ResolvedBroadcast | null> => {
	if (request.articles.length > 1) throw new DefaultError(t("notifications.broadcast.errors.articles"));
	const found = await catalogOf(app.wm.current(), ctx, request.catalogName);
	if (!found) return null;
	const { catalog, resourceId } = found;
	const branch = await broadcastBranchOf(app, ctx, catalog, resourceId);
	if (branch.status !== "allowed") {
		const key = `notifications.broadcast.availability.${branch.status}` as const;
		const values = branch.status === "wrong-branch" ? { branch: branch.mainBranch } : {};
		throw new DefaultError(t(key, values), undefined, { messageTemplate: { key, values } });
	}
	const fp = app.wm.current().getFileProvider();
	const articles: BroadcastArticle[] = [];
	const refPaths = new Map<string, string>();
	for (const refPath of request.articles) {
		const article = catalog.findItemByItemRef<Article>(fp.getItemRef(new Path(refPath)));
		if (!article) {
			throw new DefaultError(t("notifications.broadcast.error.missing-selection", { path: refPath }));
		}
		const path = catalog.getRepositoryRelativePath(article.ref).value;
		const title = article.getTitle() || article.getFileName();
		const version = await gitBlobOid(await fp.readAsBinary(article.ref.path));
		articles.push({ path, title, version });
		refPaths.set(path, refPath);
	}

	return {
		draft: {
			resourceId,
			mainBranch: branch.mainBranch,
			catalogTitle: catalog.props.title,
			groups: request.groups,
			...(request.users?.length && { users: request.users }),
			articles,
		},
		refPaths,
	};
};
