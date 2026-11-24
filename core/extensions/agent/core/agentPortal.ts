import { env } from "@app/resolveModule/env";

export const getPortalAgentConfig = () => ({
	gesUrl: env("GES_URL"),
	modelId: env("AGENT_MODEL"),
	reasoningEffort: env("AGENT_REASONING_EFFORT"),
	secret: env("AGENT_PORTAL_SECRET"),
});
