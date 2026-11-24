import { getExecutingEnvironment } from "@app/resolveModule/env";
import { ResponseKind } from "@app/types/ResponseKind";
import { DesktopModeMiddleware } from "@core/Api/middleware/DesktopModeMiddleware";
import type Context from "@core/Context/Context";
import { relocateToUrl } from "@ext/enterprise/components/SingInOut/hooks/useSignIn";
import enterGesCloudOrganization from "@ext/enterprise-cloud/desktop/enterGesCloudOrganization";
import { GesCloudHandoffRefusal, type GesCloudHandoffRefusalReason } from "@ext/enterprise-cloud/GesCloudApi";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import t from "@ext/localization/locale/translate";
import { Command } from "../../types/Command";

export type SwitchOrganizationCommandResult = "switched" | GesCloudHandoffRefusalReason;

const switchOrganization: Command<
	{ ctx: Context; redirectUrl: string; organizationId: string },
	SwitchOrganizationCommandResult
> = Command.create({
	path: "enterpriseCloud/switchOrganization",

	middlewares: [new DesktopModeMiddleware()],

	kind: ResponseKind.json,

	async do({ ctx, redirectUrl, organizationId }) {
		if (getExecutingEnvironment() === "web") {
			relocateToUrl(redirectUrl);
			return "switched";
		}

		if (getExecutingEnvironment() !== "tauri") {
			await this._commands.workspace.remove.do({ ctx, id: this._app.wm.current().path() });
			return "switched";
		}

		const appUrl = await this._app.enterpriseCloudManager.getDesktopAppUrl();
		if (!appUrl) throw new DefaultError(t("enterprise.config-error"));

		let organizationUrl: string;
		try {
			// Entered before the workspace is dropped, so a dead app session does not leave the user without one.
			organizationUrl = await enterGesCloudOrganization(appUrl, organizationId);
		} catch (error) {
			if (error instanceof GesCloudHandoffRefusal) return error.reason;
			throw error;
		}

		await this._commands.workspace.remove.do({ ctx, id: this._app.wm.current().path() });
		await this._commands.enterpriseCloud.setGesCloudUrl.do({ gesCloudUrl: organizationUrl });
		return "switched";
	},

	params(ctx, q) {
		return { ctx, redirectUrl: q.redirectUrl, organizationId: q.organizationId };
	},
});

export default switchOrganization;
