import type Application from "@app/types/Application";
import type Context from "@core/Context/Context";
import type ContextualCatalog from "@core/FileStructue/Catalog/ContextualCatalog";
import type { BroadcastAvailability } from "@ext/enterprise/notifications/broadcast/types";
import { getResourceConfig } from "@ext/enterprise/notifications/getResourceConfig";
import { getGesUserToken } from "@ext/enterprise/utils/getGesUserToken";

export const broadcastBranchOf = async (
	app: Application,
	ctx: Context,
	catalog: ContextualCatalog,
	resourceId: string,
): Promise<BroadcastAvailability> => {
	try {
		const workspace = app.wm.current();
		const gesUrl = (await workspace.config()).enterprise?.gesUrl;
		if (!gesUrl) return { status: "unavailable" };
		const token = getGesUserToken(ctx, app.rp.getSourceDatas(ctx, workspace.path()), gesUrl);
		const config = await getResourceConfig(gesUrl, resourceId, token, AbortSignal.timeout(10_000));
		if (!config) return { status: "unavailable" };
		const mainBranch = config.mainBranch;
		if (!mainBranch) return { status: "missing-main-branch" };
		const currentBranch = await catalog.repo.gvc.getCurrentBranch(false);
		if (currentBranch?.toString() !== mainBranch) return { status: "wrong-branch", mainBranch };
		return { status: "allowed", mainBranch };
	} catch {
		return { status: "unavailable" };
	}
};
