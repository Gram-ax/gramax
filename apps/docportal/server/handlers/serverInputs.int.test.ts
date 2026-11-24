/** @jest-environment node */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { type CommandTree, createCommands } from "@app/commands";
import getApp from "@app/node/app";
import TestContext from "@app/test/TestContext";
import type Application from "@app/types/Application";
import User from "@ext/security/logic/User/User";
import DocportalApiRequest from "../logic/DocportalApiRequest";
import DocportalApiResponse from "../logic/DocportalApiResponse";
import ServerContext from "../types/ServerContext";
import api from "./api";

const SECRET = "secret outside the templates folder";

const FILES: Record<string, string> = {
	"docs/.doc-root.yaml": "title: Docs\n",
	"docs/article.md": "---\ntitle: Article\n---\n\nText\n",
	".workspace/assets/pdf/print.css": "body { color: red; }",
	".workspace/assets/secret.css": SECRET,
	".workspace/assets/word/secret.css": SECRET,
	".workspace/secret.css": SECRET,
	"secret.css": SECRET,
};

let root: string;
let app: Application;
let commands: CommandTree;

let target: Server;
let targetUrl: string;
let targetHits: string[];

const call = async (command: string, query: string, init?: RequestInit) => {
	const request = new Request(`http://portal.test/api/${command}?${query}`, init);
	const context = new ServerContext(
		new URL(request.url),
		new DocportalApiRequest(request),
		new DocportalApiResponse(new Response()),
		app,
		commands,
	);
	return (await api(context)) as Response;
};

const asAdmin = () =>
	jest
		.spyOn(app.contextFactory, "fromNode")
		.mockImplementation(
			async () => new TestContext({ user: new User(true, { id: "admin", name: "admin", mail: "" }) }),
		);

describe("docportal API keeps request inputs inside the server's own reach", () => {
	beforeAll(async () => {
		root = mkdtempSync(join(tmpdir(), "gx-docportal-inputs-"));
		for (const [path, content] of Object.entries(FILES)) {
			mkdirSync(dirname(join(root, path)), { recursive: true });
			writeFileSync(join(root, path), content);
		}

		targetHits = [];
		target = createServer((req, res) => {
			targetHits.push(req.url ?? "");
			res.setHeader("Content-Type", "application/json");
			res.end(JSON.stringify({ ok: true }));
		});
		await new Promise<void>((resolve) => target.listen(0, "127.0.0.1", resolve));
		targetUrl = `http://127.0.0.1:${(target.address() as AddressInfo).port}`;

		delete global.app;
		delete global.commands;
		delete global.config;
		delete process.env.GES_URL;
		process.env.ROOT_PATH = root;
		app = await getApp();
		commands = createCommands(app);
	});

	afterEach(() => {
		jest.restoreAllMocks();
		targetHits = [];
	});

	afterAll(async () => {
		await new Promise((resolve) => target.close(resolve));
		rmSync(root, { recursive: true, force: true });
	});

	describe("pdf/template", () => {
		test("gives a visitor a template of the workspace", async () => {
			const response = await call("pdf/template", "name=print.css");

			expect(response.status).toBe(200);
			expect(await response.text()).toBe("body { color: red; }");
		});

		test.each([
			"../secret.css",
			"../word/secret.css",
			"../../secret.css",
			"../../../secret.css",
			"..\\..\\..\\secret.css",
			"/../../../secret.css",
			"sub/../../secret.css",
		])("does not read %s outside the templates folder", async (name) => {
			const response = await call("pdf/template", `name=${encodeURIComponent(name)}`);

			expect(await response.text()).not.toContain(SECRET);
		});
		test("does not read a file by a name repeated in the query, which next passes as an array", async () => {
			const template = commands.pdf.template;
			const params = template.params(new TestContext(), { name: ["..", "secret.css"] } as never, undefined);

			expect(await template.do(params)).toBeNull();
		});
	});

	describe("AI commands with an address from the visitor", () => {
		test.each(["ai/server/checkServer", "ai/server/checkAuth"])(
			"%s does not send a request from the server to an address from the query",
			async (command) => {
				asAdmin();

				const response = await call(command, `apiUrl=${encodeURIComponent(targetUrl)}`, {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({ token: "token" }),
				});

				expect(targetHits).toEqual([]);
				expect(response.status).toBe(403);
				expect((await response.json()).message).toMatch(
					/недоступно на портале|not available on the documentation portal/i,
				);
			},
		);

		test.each([
			["ai/text/generate", "catalogName=docs&command=hello"],
			["ai/text/prettify", "catalogName=docs&command=hello"],
			["ai/audio/transcribe", "catalogName=docs"],
		])("%s does not send a request to the address from the AI cookie", async (command, query) => {
			asAdmin();
			jest.spyOn(app.adp, "getEditorAiData").mockReturnValue({
				apiUrl: targetUrl,
				token: "token",
				instanceName: "",
			});

			const response = await call(command, query, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ text: "text" }),
			});

			expect(targetHits).toEqual([]);
			expect(response.status).toBe(403);
			expect((await response.json()).message).toMatch(
				/недоступно на портале|not available on the documentation portal/i,
			);
		});
	});
});
