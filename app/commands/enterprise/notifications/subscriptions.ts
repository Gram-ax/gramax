import { Command } from "@app/types/Command";
import { ResponseKind } from "@app/types/ResponseKind";
import { DesktopModeMiddleware } from "@core/Api/middleware/DesktopModeMiddleware";
import type Context from "@core/Context/Context";
import Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import { ItemType } from "@core/FileStructue/Item/ItemType";
import { EnterpriseMiddleware } from "@ext/enterprise/logic/EnterpriseMiddleware";
import { enterpriseApiFor } from "@ext/enterprise/logic/enterpriseApiFor";
import { catalogOf } from "@ext/enterprise/notifications/logic/catalogOf";
import type {
	databaseNotConfigured,
	Subscriber,
	SubscriberCandidate,
	SubscriptionSelection,
	SubscriptionSettings,
	SubscriptionTarget,
} from "@ext/enterprise/notifications/subscriptions/types";

const subscriptions: Command<
	{
		ctx: Context;
		catalogName: string;
		path: string;
		operation: string;
		query: string;
		kind?: Subscriber["kind"];
		selection?: SubscriptionSelection;
	},
	SubscriptionSettings | { reason: typeof databaseNotConfigured } | SubscriberCandidate[] | Subscriber[] | null
> = Command.create({
	path: "enterprise/notifications/subscriptions",
	kind: ResponseKind.json,
	middlewares: [new DesktopModeMiddleware(), new EnterpriseMiddleware()],
	async do({ ctx, catalogName, path, operation, query, kind, selection }) {
		const workspace = this._app.wm.current();
		const fp = workspace.getFileProvider();
		const found = await catalogOf(workspace, ctx, catalogName);
		const ges = await enterpriseApiFor(this._app, ctx, workspace);
		if (!found || !ges) return null;
		const { api, token } = ges;
		const { catalog, resourceId } = found;
		const article = path ? catalog.findItemByItemRef<Article>(fp.getItemRef(new Path(path))) : undefined;
		if (path && !article) return null;
		const target: SubscriptionTarget = {
			resourceId,
			path: article ? catalog.getRepositoryRelativePath(article.ref).value : "",
			nodeKind: !article ? "catalog" : article.type === ItemType.category ? "section" : "article",
			title: article?.getTitle() || catalog.props.title || catalogName,
		};
		if (operation === "search") return api.getSubscriberCandidates(token, target, query, kind);
		if (operation === "preview")
			return api.previewSubscribers(token, target, (selection as SubscriptionSelection).subscribers);
		const state = selection
			? await api.saveSubscription(token, target, selection)
			: await api
					.getSubscriptionState(token, target)
					.catch((error) => api.subscriptionSettingsLoadFailure(error));
		if ("reason" in state) return state;
		return {
			...state,
			via: state.via.map((source) => ({
				...source,
				refPath: source.path ? catalog.getItemRefPath(new Path(source.path)).value : "",
			})),
			target,
			hasChildren: target.nodeKind !== "article",
			mainBranch: state.mainBranch,
			currentBranch: (await catalog.repo.gvc.getCurrentBranch(false))?.toString() || null,
		};
	},
	params(ctx, query, body) {
		return {
			ctx,
			catalogName: query.catalogName,
			path: query.path || "",
			operation: query.operation || "state",
			query: query.q || "",
			kind: query.kind === "group" || query.kind === "user" ? query.kind : undefined,
			selection: ["save", "preview"].includes(query.operation) ? (body as SubscriptionSelection) : undefined,
		};
	},
});

export default subscriptions;
