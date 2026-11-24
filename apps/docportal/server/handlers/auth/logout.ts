import EnterpriseApi from "@ext/enterprise/EnterpriseApi";
import { getEnterpriseSourceData } from "@ext/enterpriseCommon/logic/storage/getEnterpriseSourceData";
import getStorageNameByData from "@ext/storage/logic/utils/getStorageNameByData";
import { getBasePath } from "../../../client/logic/basePath";
import { toSafeFrom } from "../../logic/safeFrom";
import type ServerContext from "../../types/ServerContext";

const logout = async (serverContext: ServerContext) => {
	const { path, req, res, app, commands } = serverContext;
	if (path.pathname !== "/api/auth/logout") return;

	const gesUrl = app.em.getConfig().gesUrl;
	const ctx = await app.contextFactory.fromNode({ req, res });

	if (gesUrl) {
		const sourceDatas = app.rp.getSourceDatas(ctx, app.wm.current().path());
		const enterpriseSource = getEnterpriseSourceData(sourceDatas, gesUrl);
		if (enterpriseSource) await new EnterpriseApi(gesUrl).logout(enterpriseSource.token);
		await commands.storage.removeSourceData.do({
			ctx,
			sourceName: getStorageNameByData(enterpriseSource),
		});
	}

	await app.amp.current().logout(ctx.cookie, req, res);
	// `EnterpriseAuth` always sends the reader to "/", outside BASE_PATH and away from the page they were on.
	if (gesUrl) res.redirect(toSafeFrom(req.query.from, getBasePath()));
};

export default logout;
