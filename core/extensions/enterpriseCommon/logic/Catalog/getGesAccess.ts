import type Application from "@app/types/Application";
import type Context from "@core/Context/Context";
import { getEnterpriseSourceData } from "@ext/enterpriseCommon/logic/storage/getEnterpriseSourceData";
import assert from "assert";

export const getGesAccess = async (app: Application, ctx: Context) => {
	const workspace = app.wm.current();
	const gesUrl = (await workspace.config()).enterprise?.gesUrl;
	assert(gesUrl, "GES url is required");

	const source = getEnterpriseSourceData(app.rp.getSourceDatas(ctx, workspace.path()), gesUrl);
	assert(source?.token, "GES source token is required");

	return { gesUrl, source, token: source.token };
};
