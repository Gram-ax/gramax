import { ResponseKind } from "@app/types/ResponseKind";
import { getPortalAgentConfig } from "@ext/agent/core/agentPortal";
import {
	type DocportalAgentHealthcheck,
	getPortalAgentModel,
	toPortalHealthcheck,
} from "@ext/agent/core/portalEndpoint";
import { Command } from "../../../types/Command";

const docportalHealthcheck: Command<Record<string, never>, DocportalAgentHealthcheck> = Command.create({
	path: "agent/docportal/healthcheck",

	kind: ResponseKind.json,

	async do() {
		return toPortalHealthcheck(await getPortalAgentModel(getPortalAgentConfig()));
	},

	params() {
		return {};
	},
});

export default docportalHealthcheck;
