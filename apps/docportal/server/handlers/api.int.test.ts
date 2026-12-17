/**
 * @jest-environment node
 */

import type { CommandTree } from "@app/commands";
import { isDocportal } from "@app/resolveModule/env";
import {
	articleMd,
	collectCommands,
	createSandbox,
	docRoot,
	resetServerApp,
	startServerApp,
} from "@app/test/serverAccess";
import type Application from "@app/types/Application";
import type { Command } from "@app/types/Command";
import { existsSync } from "fs";
import { join } from "path";
import DocportalApiRequest from "../logic/DocportalApiRequest";
import DocportalApiResponse from "../logic/DocportalApiResponse";
import ServerContext from "../types/ServerContext";
import api from "./api";

jest.mock("@app/resolveModule/env", () => {
	const actual = jest.requireActual("@app/resolveModule/env");
	return { ...actual, isDocportal: jest.fn(actual.isDocportal) };
});

const sandboxFiles = {
	"A/.doc-root.yaml": docRoot("A"),
	"A/article.md": articleMd("A article"),
	"A/image.png": "A image",
	"B/.doc-root.yaml": docRoot("B"),
	"B/article.md": articleMd("B article"),
};

const requestOf = (app: Application, commands: CommandTree) => (pathAndQuery: string) => {
	const url = new URL(`https://portal.example${pathAndQuery}`);
	const req = new DocportalApiRequest(new Request(url));
	return api(new ServerContext(url, req, new DocportalApiResponse(new Response()), app, commands));
};

describe("DocPortal api on a portal without GES, for a visitor who is not signed in", () => {
	let sandbox: ReturnType<typeof createSandbox>;
	let app: Application;
	let commands: CommandTree;

	const request = (pathAndQuery: string) => requestOf(app, commands)(pathAndQuery);

	beforeAll(async () => {
		sandbox = createSandbox(sandboxFiles);
		({ app, commands } = await startServerApp(sandbox.root));
	});

	afterAll(() => {
		resetServerApp();
		sandbox.dispose();
	});

	test("does not remove a catalog", async () => {
		const response = await request("/api/catalog/remove?catalogName=B");

		expect(existsSync(join(sandbox.root, "B/article.md"))).toBe(true);
		expect([401, 403]).toContain(response.status);
	});

	test("tells the visitor that a desktop-only command is not available on the portal", async () => {
		const response = await request("/api/catalog/cloud/upload?catalogName=A");

		expect(app.conf.isReadOnly).toBe(true);
		expect(response.status).toBe(403);
		expect(await response.json()).toMatchObject({
			message: expect.stringMatching(
				/недоступно на портале документации|not available on the documentation portal/,
			),
		});
	});

	test("answers two concurrent requests to one command each with its own result", async () => {
		const resolveUser = app.contextFactory.fromNode.bind(app.contextFactory);
		// The first request's user takes a while to resolve, as a GES permission refresh does.
		const fromNode = jest.spyOn(app.contextFactory, "fromNode").mockImplementation(async (args) => {
			if (args.req.query.fullResourcePath === "image.png")
				await new Promise((resolve) => setTimeout(resolve, 30));
			return resolveUser(args);
		});
		const read = async (file: string) =>
			(await request(`/api/article/resource/getByPath?catalogName=A&fullResourcePath=${file}`)).text();

		try {
			const [image, article] = await Promise.all([read("image.png"), read("article.md")]);

			expect(image).toBe("A image");
			expect(article).toContain("A article");
		} finally {
			fromNode.mockRestore();
		}
	});

	test("still gets what a reader may read", async () => {
		const response = await request("/api/article/resource/getByPath?catalogName=A&fullResourcePath=image.png");

		expect(response.status).toBe(200);
		expect(await response.text()).toBe("A image");
	});
});

describe("DocPortal api on a GES portal, for a visitor who is not signed in", () => {
	let sandbox: ReturnType<typeof createSandbox>;
	let app: Application;
	let commands: CommandTree;

	beforeAll(async () => {
		sandbox = createSandbox(sandboxFiles);
		// Refuses the connection at once, so the anonymous user comes back without any rights from GES.
		({ app, commands } = await startServerApp(sandbox.root, { gesUrl: "http://127.0.0.1:1" }));
	});

	afterAll(() => {
		resetServerApp();
		sandbox.dispose();
	});

	test("is asked to sign in instead of reading a catalog", async () => {
		const response = await requestOf(
			app,
			commands,
		)("/api/article/resource/getByPath?catalogName=A&fullResourcePath=image.png");

		expect(response.status).toBe(401);
	});
});

describe("DocPortal api, the agent commands", () => {
	// What the agent chat of the portal asks for; the other agent commands belong to the desktop app.
	const chatCommands = [
		"agent/docportal/healthcheck",
		"agent/message/queue/push",
		"agent/message/queue/remove",
		"agent/message/retry",
		"agent/message/send",
		"agent/session/cancel",
		"agent/session/create",
		"agent/session/delete",
		"agent/session/draft",
		"agent/session/saveDraft",
		"agent/session/state",
		"agent/skills/list",
	];

	let sandbox: ReturnType<typeof createSandbox>;
	let app: Application;
	let commands: CommandTree;

	/** Whether a request for the command gets as far as running it. */
	const reaches = async (command: Command<unknown, unknown>) => {
		const params = jest.spyOn(command, "params").mockReturnValue({});
		const run = jest.spyOn(command, "do").mockResolvedValue({});
		try {
			await requestOf(app, commands)(`/api/${command.path}`);
			return run.mock.calls.length > 0;
		} finally {
			params.mockRestore();
			run.mockRestore();
		}
	};

	const reached = async () => {
		const paths: string[] = [];
		for (const command of collectCommands(commands.agent)) if (await reaches(command)) paths.push(command.path);
		return paths;
	};

	beforeAll(async () => {
		sandbox = createSandbox(sandboxFiles);
		({ app, commands } = await startServerApp(sandbox.root));
	});

	afterEach(() => {
		jest.mocked(isDocportal).mockReset();
		delete process.env.AGENT_ALLOW_ANONYMOUS;
	});

	afterAll(() => {
		resetServerApp();
		sandbox.dispose();
	});

	test("blocks anonymous chat commands except healthcheck by default", async () => {
		jest.mocked(isDocportal).mockReturnValue(true);

		expect(await reached()).toEqual(["agent/docportal/healthcheck"]);
	});

	test.each([
		["the DocPortal app", true],
		["the next portal", false],
	])("%s runs the chat commands and no other when anonymous access is enabled", async (_portal, docportal) => {
		process.env.AGENT_ALLOW_ANONYMOUS = "true";
		jest.mocked(isDocportal).mockReturnValue(docportal);

		expect((await reached()).sort()).toEqual(chatCommands);
	});
});
