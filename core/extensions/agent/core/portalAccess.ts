import { env } from "@app/resolveModule/env";
import { createRateLimiter } from "@core/utils/rateLimit";
import type User from "@ext/security/logic/User/User";

const AGENT_MESSAGE_COMMANDS = new Set(["agent/message/send", "agent/message/retry"]);
const AGENT_MESSAGES_PER_MINUTE = 10;

const allowAgentMessage = createRateLimiter(AGENT_MESSAGES_PER_MINUTE);

const PORTAL_AGENT_COMMANDS = new Set([
	"agent/docportal/healthcheck",
	...AGENT_MESSAGE_COMMANDS,
	"agent/message/queue/push",
	"agent/message/queue/remove",
	"agent/session/create",
	"agent/session/state",
	"agent/session/cancel",
	"agent/session/delete",
	"agent/session/draft",
	"agent/session/saveDraft",
	"agent/skills/list",
]);

export const isPortalCommandAllowed = (commandPath: string): boolean =>
	!commandPath.startsWith("agent/") || PORTAL_AGENT_COMMANDS.has(commandPath);

export const isPortalAgentUserAllowed = (user?: User): boolean =>
	Boolean(user?.isLogged) || env("AGENT_ALLOW_ANONYMOUS") === "true";

export const isPortalAgentRequestAuthorized = (commandPath: string, user?: User): boolean =>
	!commandPath.startsWith("agent/") ||
	commandPath === "agent/docportal/healthcheck" ||
	isPortalAgentUserAllowed(user);

export const isPortalRequestWithinLimit = (commandPath: string, user: User, clientAddress: string | null): boolean => {
	if (!AGENT_MESSAGE_COMMANDS.has(commandPath)) return true;
	return allowAgentMessage(user.isLogged ? `user:${user.info.id}` : `address:${clientAddress}`);
};
