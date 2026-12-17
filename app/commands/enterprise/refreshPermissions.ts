import { Command } from "@app/types/Command";
import { ResponseKind } from "@app/types/ResponseKind";
import type Context from "@core/Context/Context";
import EnterpriseUser from "@ext/enterprise/EnterpriseUser";
import refreshEnterprisePermissions from "@ext/enterprise/utils/refreshEnterprisePermissions";

const refreshPermissions: Command<{ ctx: Context }, { changed: boolean }> = Command.create({
	path: "enterprise/refreshPermissions",

	kind: ResponseKind.json,

	async do({ ctx }) {
		const user = ctx.user;
		if (!(user instanceof EnterpriseUser)) return { changed: false };

		const before = user.permissionsFingerprint();
		const gesUrl = (await this._app.wm.current().config()).enterprise?.gesUrl;
		await refreshEnterprisePermissions(this._app, ctx, gesUrl);
		return { changed: before !== user.permissionsFingerprint() };
	},

	params(ctx) {
		return { ctx };
	},
});

export default refreshPermissions;
