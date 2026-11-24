import { ResponseKind } from "@app/types/ResponseKind";
import type Context from "@core/Context/Context";
import { getAgentMode } from "@ext/agent/core/agentMode";
import AgentResourcesProvider, { type AgentSkill, type UserAgentSkill } from "@ext/agent/core/agentResourcesProvider";
import { systemSkills } from "@ext/agent/prompts/skills/system-skills";
import { Command } from "../../../types/Command";

const skillsList: Command<{ ctx: Context; catalogName?: string }, { skills: (AgentSkill | UserAgentSkill)[] }> =
	Command.create({
		path: "agent/skills/list",

		kind: ResponseKind.json,

		async do({ ctx, catalogName }) {
			if (getAgentMode() === "readOnly") return { skills: [] };

			if (AgentResourcesProvider.isSystemCatalog(catalogName)) {
				return { skills: systemSkills };
			}

			const catalog = await this._app.wm.current().getCatalog(catalogName, ctx);
			if (!catalog) {
				return { skills: [] };
			}

			return {
				skills: await catalog.customProviders.agentResourcesProvider.getSkills(this._app, ctx, this._commands),
			};
		},

		params(ctx, q) {
			return {
				ctx,
				catalogName: q.catalogName ? String(q.catalogName) : undefined,
			};
		},
	});

export default skillsList;
