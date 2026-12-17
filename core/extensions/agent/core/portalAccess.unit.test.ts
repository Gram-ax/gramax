import type User from "@ext/security/logic/User/User";
import { isPortalAgentRequestAuthorized, isPortalAgentUserAllowed } from "./portalAccess";

const anonymousUser = { isLogged: false } as User;
const loggedUser = { isLogged: true } as User;

describe("portalAccess", () => {
	afterEach(() => {
		delete process.env.AGENT_ALLOW_ANONYMOUS;
	});

	describe("isPortalAgentUserAllowed", () => {
		it("denies anonymous users by default", () => {
			expect(isPortalAgentUserAllowed(anonymousUser)).toBe(false);
			expect(isPortalAgentUserAllowed(undefined)).toBe(false);
		});

		it("denies anonymous users when AGENT_ALLOW_ANONYMOUS is false", () => {
			process.env.AGENT_ALLOW_ANONYMOUS = "false";

			expect(isPortalAgentUserAllowed(anonymousUser)).toBe(false);
		});

		it("allows anonymous users when AGENT_ALLOW_ANONYMOUS is true", () => {
			process.env.AGENT_ALLOW_ANONYMOUS = "true";

			expect(isPortalAgentUserAllowed(anonymousUser)).toBe(true);
		});

		it("always allows logged-in users", () => {
			expect(isPortalAgentUserAllowed(loggedUser)).toBe(true);

			process.env.AGENT_ALLOW_ANONYMOUS = "false";
			expect(isPortalAgentUserAllowed(loggedUser)).toBe(true);
		});
	});

	describe("isPortalAgentRequestAuthorized", () => {
		it("allows non-agent commands for anonymous users", () => {
			expect(isPortalAgentRequestAuthorized("catalog/get", anonymousUser)).toBe(true);
		});

		it("allows healthcheck for anonymous users so it can report unavailable", () => {
			expect(isPortalAgentRequestAuthorized("agent/docportal/healthcheck", anonymousUser)).toBe(true);
		});

		it("blocks other agent commands for anonymous users by default", () => {
			expect(isPortalAgentRequestAuthorized("agent/message/send", anonymousUser)).toBe(false);
			expect(isPortalAgentRequestAuthorized("agent/session/create", anonymousUser)).toBe(false);
		});

		it("allows other agent commands for anonymous users when AGENT_ALLOW_ANONYMOUS is true", () => {
			process.env.AGENT_ALLOW_ANONYMOUS = "true";

			expect(isPortalAgentRequestAuthorized("agent/message/send", anonymousUser)).toBe(true);
		});

		it("allows other agent commands for logged-in users", () => {
			expect(isPortalAgentRequestAuthorized("agent/message/send", loggedUser)).toBe(true);
		});
	});
});
