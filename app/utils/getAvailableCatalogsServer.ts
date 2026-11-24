import type Application from "@app/types/Application";
import type Context from "@core/Context/Context";
import { type AvailableCatalogsServer, gesCloudServer, gesServer } from "@ext/enterprise/utils/availableCatalogsServer";
import { getEnterpriseSourceData } from "@ext/enterpriseCommon/logic/storage/getEnterpriseSourceData";

/** `account` tells apart the lists of different users of one server. */
const getAvailableCatalogsServer = async (
	app: Application,
	ctx: Context,
): Promise<{ server: AvailableCatalogsServer; account: string } | undefined> => {
	const { enterpriseCloudManager, wm, rp } = app;

	if (enterpriseCloudManager.isEnabled()) {
		if (!ctx.user.isLogged) return;
		const { url } = await enterpriseCloudManager.getConfig();
		return { server: gesCloudServer(url), account: ctx.user.info.mail };
	}

	const workspace = wm.current();
	const gesUrl = (await workspace.config()).enterprise?.gesUrl;
	const token = gesUrl && getEnterpriseSourceData(rp.getSourceDatas(ctx, workspace.path()), gesUrl)?.token;
	if (!token) return;
	return { server: gesServer(gesUrl, token), account: token };
};

export default getAvailableCatalogsServer;
