/**
 * @jest-environment node
 */

import getCommands from "@app/node/commands";
import { articleMd, createSandbox, docRoot, PortalUser, resetServerApp, startServerApp } from "@app/test/serverAccess";
import TestContext from "@app/test/TestContext";
import type Application from "@app/types/Application";
import type ApiRequest from "@core/Api/ApiRequest";
import type ApiResponse from "@core/Api/ApiResponse";
import { EventEmitter } from "events";
import route from "../../pages/api/[...route]";

/** What Next hands the route: it emits `close` once the response is sent. */
class NextResponse extends EventEmitter {
	statusCode = 200;
	headers: Record<string, string> = {};
	body: unknown;

	setHeader(name: string, value: string) {
		this.headers[name.toLowerCase()] = value;
	}

	getHeader(name: string) {
		return this.headers[name.toLowerCase()];
	}

	send(body: unknown) {
		this.body = body;
		this.emit("close");
	}

	end(body?: unknown) {
		if (body !== undefined) this.body = body;
		this.emit("close");
	}
}

describe("the Next command route, for two concurrent requests to one command", () => {
	let sandbox: ReturnType<typeof createSandbox>;
	let app: Application;

	beforeAll(async () => {
		sandbox = createSandbox({
			"A/.doc-root.yaml": docRoot("A"),
			"A/one.md": articleMd("One"),
			"A/two.md": articleMd("Two"),
		});
		({ app } = await startServerApp(sandbox.root));
	});

	afterAll(() => {
		resetServerApp();
		sandbox.dispose();
	});

	test("answers each request with its own result", async () => {
		const reader = new PortalUser({ catalogs: { A: ["ReadCatalogContent"] } });
		// The first request's user takes a while to resolve, as a GES permission refresh does.
		const fromNode = jest.spyOn(app.contextFactory, "fromNode").mockImplementation(async ({ query }) => {
			if (query?.logicPath === "A/one") await new Promise((resolve) => setTimeout(resolve, 30));
			return new TestContext({ user: reader });
		});
		const request = async (logicPath: string) => {
			const req = {
				method: "GET",
				headers: {},
				// Next's request always has the socket; the portal rate limit reads the client address from it.
				socket: { remoteAddress: "127.0.0.1" },
				body: "",
				query: { route: ["article", "features", "getRenderContentByLogicPath"], catalogName: "A", logicPath },
			} as unknown as ApiRequest;
			const res = new NextResponse();
			await route(req, res as unknown as ApiResponse);
			return res.body as { title: string } | undefined;
		};

		try {
			const [one, two] = await Promise.all([request("A/one"), request("A/two")]);

			expect(one?.title).toBe("One");
			expect(two?.title).toBe("Two");
		} finally {
			fromNode.mockRestore();
		}
	});
});

describe("the Next command route, for the agent commands", () => {
	let sandbox: ReturnType<typeof createSandbox>;
	let app: Application;

	const request = async (commandPath: string) => {
		const req = {
			method: "GET",
			headers: {},
			socket: { remoteAddress: "127.0.0.1" },
			body: "",
			query: { route: commandPath.split("/") },
		} as unknown as ApiRequest;
		const res = new NextResponse();
		await route(req, res as unknown as ApiResponse);
		return res;
	};

	beforeAll(async () => {
		sandbox = createSandbox({ "A/.doc-root.yaml": docRoot("A"), "A/one.md": articleMd("One") });
		({ app } = await startServerApp(sandbox.root));
	});

	afterAll(() => {
		resetServerApp();
		sandbox.dispose();
	});

	test("runs the agent chat healthcheck for a reader", async () => {
		const healthcheck = getCommands(app).agent.docportal.healthcheck;
		const params = jest.spyOn(healthcheck, "params").mockReturnValue({});
		const run = jest.spyOn(healthcheck, "do").mockResolvedValue({ available: true });

		try {
			const res = await request("agent/docportal/healthcheck");

			expect(res.statusCode).toBe(200);
			expect(run).toHaveBeenCalledTimes(1);
		} finally {
			params.mockRestore();
			run.mockRestore();
		}
	});

	test("does not find an agent command the portal chat does not use", async () => {
		const res = await request("agent/browser/click");

		expect(res.statusCode).toBe(404);
	});
});
