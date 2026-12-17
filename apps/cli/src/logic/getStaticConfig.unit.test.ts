import type { AppConfig } from "@app/config/AppConfig";
import { getStaticConfig } from "./getStaticConfig";

const SECRET = "secret-value";

const serverConfig = {
	version: "1.0.0",
	paths: { root: "/home/builder/catalogs" },
	tokens: { share: SECRET, cookie: "generated-for-the-build", healthcheck: SECRET },
	admin: { login: SECRET, password: SECRET },
	mail: { user: SECRET, password: SECRET },
	portalAi: { enabled: true, apiUrl: "https://ai", token: SECRET, instanceName: "instance" },
} as unknown as AppConfig;

const publicAi = { enabled: true, apiUrl: "https://ai", token: "public-token", instanceName: "instance" };

describe("Configuration of a static site", () => {
	const config = getStaticConfig(serverConfig, { features: "feature", portalAi: publicAi });

	test("holds no credentials of the server", () => {
		expect(JSON.stringify(config)).not.toContain(SECRET);
	});

	test("holds no paths of the machine that builds the site", () => {
		expect(JSON.stringify(config)).not.toContain("/home/builder");
	});

	test("keeps the objects the browser code reads the credentials from", () => {
		expect(config.admin).toEqual({ login: null, password: null });
		expect(config.mail).toEqual({ user: "", password: "" });
		expect(config.tokens).toEqual({ share: null, cookie: "generated-for-the-build", healthcheck: null });
	});

	test("carries the public token of the AI and not the server's one", () => {
		expect(config.portalAi.token).toBe("public-token");
	});
});
