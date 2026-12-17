import { ResponseKind } from "@app/types/ResponseKind";
import type Context from "@core/Context/Context";
import { getPortalAgentConfig } from "@ext/agent/core/agentPortal";
import { isPortalAgentUserAllowed } from "@ext/agent/core/portalAccess";
import {
	type DocportalAgentHealthcheck,
	getPortalAgentState,
	toPortalHealthcheck,
} from "@ext/agent/core/portalEndpoint";
import { Command } from "../../../types/Command";

const docportalHealthcheck: Command<{ ctx: Context }, DocportalAgentHealthcheck> = Command.create({
	path: "agent/docportal/healthcheck",

	kind: ResponseKind.json,

	async do({ ctx }) {
		if (!isPortalAgentUserAllowed(ctx.user)) return { enabled: false, available: false };
		return toPortalHealthcheck(await getPortalAgentState(getPortalAgentConfig()));
	},

	params(ctx) {
		return { ctx };
	},
});

export default docportalHealthcheck;
