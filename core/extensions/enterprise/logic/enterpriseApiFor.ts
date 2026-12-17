import type Application from "@app/types/Application";
import type Context from "@core/Context/Context";
import EnterpriseApi from "@ext/enterprise/EnterpriseApi";
import { getGesUserToken } from "@ext/enterprise/utils/getGesUserToken";
import type { Workspace } from "@ext/workspace/Workspace";

export const enterpriseApiFor = async (
	app: Application,
	ctx: Context,
	workspace: Workspace = app.wm.current(),
): Promise<{ api: EnterpriseApi; token: string } | null> => {
	const gesUrl = (await workspace.config()).enterprise?.gesUrl;
	if (!gesUrl) return null;
	const token = getGesUserToken(ctx, app.rp.getSourceDatas(ctx, workspace.path()), gesUrl);
	return token ? { api: new EnterpriseApi(gesUrl), token } : null;
};

export const requireEnterpriseApi = async (
	app: Application,
	ctx: Context,
	workspace: Workspace = app.wm.current(),
): Promise<{ api: EnterpriseApi; token: string }> => {
	const ges = await enterpriseApiFor(app, ctx, workspace);
	if (!ges) throw new Error("Enterprise server is not configured");
	return ges;
};
