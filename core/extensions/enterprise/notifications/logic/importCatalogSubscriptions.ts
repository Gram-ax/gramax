import type Application from "@app/types/Application";
import type ContextualCatalog from "@core/FileStructue/Catalog/ContextualCatalog";
import { enterpriseApiFor } from "@ext/enterprise/logic/enterpriseApiFor";
import { catalogResourceId } from "@ext/enterprise/notifications/logic/catalogResourceId";
import { getMainBranch } from "@ext/enterprise/utils/mainBranch";
import { addEvent, Level, traced } from "@ext/loggers/opentelemetry";
import type { Workspace } from "@ext/workspace/Workspace";

const initializedBranches = new WeakMap<object, string>();
const checkingCatalogs = new WeakMap<object, WeakSet<object>>();

export const importSubscriptionsOnOpen = (
	app: Application,
	workspace: Workspace,
	catalog: ContextualCatalog,
): Promise<void> | undefined => {
	const repo = catalog.deref;
	const user = catalog.ctx.user;
	if (user?.type !== "enterprise" || !catalog.repo?.gvc) return;
	if (initializedBranches.get(repo) === getMainBranch(user, catalog)) return;
	const checking = checkingCatalogs.get(repo) ?? new WeakSet<object>();
	if (checking.has(user)) return;
	checking.add(user);
	checkingCatalogs.set(repo, checking);
	return traced("import-catalog-subscriptions", async () => {
		try {
			const resourceId = await catalogResourceId(catalog);
			if (!resourceId) return;
			const ges = await enterpriseApiFor(app, catalog.ctx, workspace);
			if (!ges) return;
			const target = {
				resourceId,
				path: "",
				nodeKind: "catalog" as const,
				title: catalog.props.title || catalog.name,
			};
			const state = await ges.api.getSubscriptionState(ges.token, target);
			if (state.mainBranch && state.legacyImported) initializedBranches.set(repo, state.mainBranch);
		} catch (error) {
			addEvent("legacy-import-failed", Level.Internal, { error: String(error) });
		} finally {
			checking.delete(user);
		}
	});
};
