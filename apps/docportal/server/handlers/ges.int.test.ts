/**
 * @jest-environment node
 */

import type { CommandTree } from "@app/commands";
import { articleMd, createSandbox, docRoot, resetServerApp, startServerApp } from "@app/test/serverAccess";
import type Application from "@app/types/Application";
import { createServer, type Server } from "http";
import type { AddressInfo } from "net";
import DocportalApiRequest from "../logic/DocportalApiRequest";
import DocportalApiResponse from "../logic/DocportalApiResponse";
import ServerContext from "../types/ServerContext";
import auth from "./auth";
import metrics from "./metrics";
import publicApi from "./publicApi";

const sandboxFiles = {
	"A/.doc-root.yaml": docRoot("A"),
	"A/article.md": articleMd("A article"),
};

type Handler = (context: ServerContext) => Promise<Response | undefined> | Response | undefined;

const requestOf =
	(app: Application, commands: CommandTree, handler: Handler) =>
	(pathAndQuery: string, init?: RequestInit): Promise<Response> => {
		const url = new URL(`https://portal.example${pathAndQuery}`);
		const headers = { host: "portal.example", "x-forwarded-proto": "https", ...init?.headers };
		const req = new DocportalApiRequest(new Request(url, { ...init, headers }));
		return Promise.resolve(
			handler(new ServerContext(url, req, new DocportalApiResponse(new Response()), app, commands)),
		) as Promise<Response>;
	};

const locationOf = (response: Response) => response.headers.get("location");

// The jest setup stubs `window` for every environment; a server has none, and `nookies` and the page's
// last-visited memory both take its presence for a browser.
let window: PropertyDescriptor | undefined;
const withoutWindow = () => {
	beforeAll(() => {
		window = Object.getOwnPropertyDescriptor(globalThis, "window");
		delete (globalThis as { window?: unknown }).window;
	});
	afterAll(() => {
		if (window) Object.defineProperty(globalThis, "window", window);
	});
};

describe("DocPortal on a GES portal under BASE_PATH, for a visitor who is not signed in", () => {
	const env = { BASE_PATH: process.env.BASE_PATH, ALLOWED_GRAMAX_URLS: process.env.ALLOWED_GRAMAX_URLS };
	let sandbox: ReturnType<typeof createSandbox>;
	let app: Application;
	let commands: CommandTree;

	withoutWindow();

	const authRequest = (pathAndQuery: string) => requestOf(app, commands, auth)(pathAndQuery);
	const apiRequest = (pathAndQuery: string, init?: RequestInit) =>
		requestOf(app, commands, publicApi)(pathAndQuery, init);

	beforeAll(async () => {
		process.env.BASE_PATH = "/docs";
		process.env.ALLOWED_GRAMAX_URLS = "https://allowed.example";
		sandbox = createSandbox(sandboxFiles);
		// Refuses the connection at once: GES is down, which is what most of these cases are about.
		({ app, commands } = await startServerApp(sandbox.root, { gesUrl: "http://127.0.0.1:1" }));
	});

	afterAll(() => {
		resetServerApp();
		sandbox.dispose();
		for (const [name, value] of Object.entries(env)) {
			if (value === undefined) delete process.env[name];
			else process.env[name] = value;
		}
	});

	describe("sign-in and sign-out", () => {
		test("asks GES to come back to one /docs/api/auth/assert, with the page the reader was on", async () => {
			const response = await authRequest("/api/auth/login?from=%2Fdocs%2Fa%3Fx%3D1%26y%3D2");

			expect(response.status).toBe(307);
			const location = locationOf(response);
			expect(location).toContain("/sso/login?from=%2Fdocs%2Fa%3Fx%3D1%26y%3D2&redirect=");
			expect(decodeURIComponent(location.split("redirect=")[1])).toBe(
				"https://portal.example/docs/api/auth/assert",
			);
		});

		test("takes the address the way the sign-in button sends it, encoded twice", async () => {
			const location = locationOf(await authRequest("/api/auth/login?from=%252Fdocs%252Fteam%252Fguide"));

			expect(location).toContain("/sso/login?from=%2Fdocs%2Fteam%2Fguide&redirect=");
		});

		test.each([
			["no from", "/api/auth/login"],
			["a foreign site", "/api/auth/login?from=https%3A%2F%2Fevil.example%2Fx"],
			["a protocol-relative url", "/api/auth/login?from=%2F%2Fevil.example"],
		])("sends the reader back to the portal home when from is %s", async (_name, url) => {
			const location = locationOf(await authRequest(url));

			expect(location).toContain("/sso/login?from=%2Fdocs%2F&redirect=");
		});

		test("signs out to the page the reader was on, inside BASE_PATH", async () => {
			const response = await authRequest("/api/auth/logout?from=%2Fdocs%2Fa");

			expect(response.status).toBe(307);
			expect(locationOf(response)).toBe("/docs/a");
		});

		test("signs out to the portal home without from", async () => {
			expect(locationOf(await authRequest("/api/auth/logout"))).toBe("/docs/");
		});

		test("answers a page with letters outside ASCII in its address with a header the server can send", async () => {
			const from = encodeURIComponent("/docs/a?q=поиск");
			const response = await authRequest(`/api/auth/assert?oneTimeCode=bad&from=${from}`);

			expect(response.status).toBe(307);
			expect(locationOf(response)).toBe("/docs/a?q=%D0%BF%D0%BE%D0%B8%D1%81%D0%BA");
		});

		test("does not fail the sign-in callback when GES does not answer, and leaves a trace of it in the log", async () => {
			const logError = jest.spyOn(app.logger, "logError");
			const response = await authRequest("/api/auth/assert?oneTimeCode=bad&from=https%3A%2F%2Fevil.example");

			expect(response.status).toBe(307);
			expect(locationOf(response)).toBe("/docs/");
			// `fetch` throws an error of another realm, which `expect.any(Error)` does not recognise.
			expect(logError).toHaveBeenCalledWith(expect.objectContaining({ message: "fetch failed" }), true);
			logError.mockRestore();
		});
	});

	describe("public api", () => {
		test.each([
			["a token GES does not know", "Bearer garbage"],
			["another scheme", "Basic abc"],
		])("answers 401 for %s", async (_name, authorization) => {
			const response = await apiRequest("/api/catalogs", { headers: { authorization } });

			expect(response.status).toBe(401);
			expect(await response.json()).toMatchObject({ error: "401 Unauthorized" });
		});

		test("answers the preflight of an origin from the list", async () => {
			const response = await apiRequest("/api/catalogs", {
				method: "OPTIONS",
				headers: { origin: "https://allowed.example", "access-control-request-headers": "authorization" },
			});

			expect(response.status).toBe(204);
			expect(response.headers.get("access-control-allow-origin")).toBe("https://allowed.example");
			expect(response.headers.get("access-control-allow-headers")).toBe("authorization");
		});

		test("refuses an origin that is not on the list", async () => {
			const response = await apiRequest("/api/catalogs", { headers: { origin: "https://evil.example" } });

			expect(response.status).toBe(403);
			expect(await response.json()).toMatchObject({ message: expect.stringContaining("Origin not allowed") });
		});

		test("refuses a method that reads nothing", async () => {
			const response = await apiRequest("/api/catalogs", { method: "POST" });

			expect(response.status).toBe(405);
		});

		test("leaves the routes of other handlers alone", async () => {
			expect(await apiRequest("/api/page/getPageData")).toBeUndefined();
		});
	});
});

describe("DocPortal sign-in by a mailed code, under BASE_PATH", () => {
	const basePath = process.env.BASE_PATH;
	let ges: Server;
	let sandbox: ReturnType<typeof createSandbox>;
	let app: Application;
	let commands: CommandTree;

	withoutWindow();

	beforeAll(async () => {
		ges = createServer((_req, res) => {
			res.setHeader("Content-Type", "application/json");
			res.end(JSON.stringify({ oneTimeCode: "one-time-code" }));
		});
		await new Promise<void>((resolve) => ges.listen(0, "127.0.0.1", resolve));
		process.env.BASE_PATH = "/docs";
		sandbox = createSandbox(sandboxFiles);
		({ app, commands } = await startServerApp(sandbox.root, {
			gesUrl: `http://127.0.0.1:${(ges.address() as AddressInfo).port}`,
		}));
	});

	afterAll(async () => {
		resetServerApp();
		sandbox.dispose();
		await new Promise((resolve) => ges.close(resolve));
		if (basePath === undefined) delete process.env.BASE_PATH;
		else process.env.BASE_PATH = basePath;
	});

	test("answers the address of assert with one slash before /docs", async () => {
		const url = new URL("https://portal.example/api/auth/mailLoginOTP");
		const req = new DocportalApiRequest(
			new Request(url, { method: "POST", headers: { host: "portal.example", "x-forwarded-proto": "https" } }),
			{ email: "reader@test.com", otp: "123456" },
		);
		const response = await auth(
			new ServerContext(url, req, new DocportalApiResponse(new Response()), app, commands),
		);

		expect(await response.text()).toBe("https://portal.example/docs/api/auth/assert?oneTimeCode=one-time-code");
	});
});

describe("DocPortal metrics", () => {
	let sandbox: ReturnType<typeof createSandbox>;
	let app: Application;
	let commands: CommandTree;

	beforeAll(async () => {
		sandbox = createSandbox(sandboxFiles);
		({ app, commands } = await startServerApp(sandbox.root));
	});

	afterAll(() => {
		resetServerApp();
		sandbox.dispose();
	});

	test("are served in the Prometheus format under the names the portal has always used", async () => {
		const response = await requestOf(app, commands, metrics)("/api/metrics");

		expect(response.status).toBe(200);
		expect(response.headers.get("content-type")).toContain("text/plain");
		expect(await response.text()).toContain("api_http_requests_total");
	});

	test("are not the answer to any other path", async () => {
		expect(await requestOf(app, commands, metrics)("/api/catalogs")).toBeUndefined();
	});
});
