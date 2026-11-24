import type Application from "@app/types/Application";
import type Context from "@core/Context/Context";
import NotificationsApi from "@ext/enterprise/notifications/center/NotificationsApi";
import { getGesUserToken } from "@ext/enterprise/utils/getGesUserToken";

export const notificationsApiFor = async (app: Application, ctx: Context): Promise<NotificationsApi | null> => {
	const workspace = app.wm.current();
	const gesUrl = (await workspace.config()).enterprise?.gesUrl;
	if (!gesUrl) return null;
	const token = getGesUserToken(ctx, app.rp.getSourceDatas(ctx, workspace.path()), gesUrl);
	return token ? new NotificationsApi(gesUrl, token) : null;
};
