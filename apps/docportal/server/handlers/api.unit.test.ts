/** @jest-environment node */
import type { CommandTree } from "@app/commands";
import type Application from "@app/types/Application";
import { Command } from "@app/types/Command";
import { ResponseKind } from "@app/types/ResponseKind";
import DocportalApiRequest from "../logic/DocportalApiRequest";
import DocportalApiResponse from "../logic/DocportalApiResponse";
import ServerContext from "../types/ServerContext";
import api from "./api";

const plainCommand = (path: string, result: unknown) =>
	Command.create<Record<string, never>, unknown>({
		path,
		kind: ResponseKind.plain,
		do: () => result,
		params: () => ({}),
	});

type RequestOptions = {
	user?: unknown;
	remoteAddress?: string | null;
	forwardedFor?: string;
	onFromNode?: (res: DocportalApiResponse) => void;
};

const request = async (
	command: Command<unknown, unknown>,
	{ user, remoteAddress, forwardedFor, onFromNode }: RequestOptions = {},
) => {
	const url = new URL(`https://portal.example/api/${command.path}`);
	const app = {
		contextFactory: {
			fromNode: async ({ res }: { res: DocportalApiResponse }) => {
				onFromNode?.(res);
				return { user };
			},
		},
	} as unknown as Application;
	const commands = { command } as unknown as CommandTree;
	const bunReq = new Request(url, { headers: forwardedFor ? { "x-forwarded-for": forwardedFor } : {} });
	const context = new ServerContext(
		url,
		new DocportalApiRequest(bunReq, undefined, remoteAddress),
		new DocportalApiResponse(new Response()),
		app,
		commands,
	);
	return await api(context);
};

describe("DocPortal api, a command answering in plain text", () => {
	test("sends an object result as JSON, which the client parses", async () => {
		const aiData = { apiUrl: "", token: "", instanceName: "" };

		const response = await request(plainCommand("ai/server/getData", aiData));

		expect(response.status).toBe(200);
		await expect(response.json()).resolves.toEqual(aiData);
	});

	test("sends a text result as is", async () => {
		const response = await request(plainCommand("catalog/share/getShareLink", "https://portal.example/share"));

		expect(await response.text()).toBe("https://portal.example/share");
	});

	test("sends nothing for an empty result", async () => {
		const response = await request(plainCommand("ai/server/setData", undefined));

		expect(await response.text()).toBe("");
	});
});

describe("DocPortal api, a streaming command", () => {
	test("returns the response before the iterator completes", async () => {
		let finishIterator!: () => void;
		const iteratorFinished = new Promise<void>((resolve) => {
			finishIterator = resolve;
		});
		const iterator = (async function* () {
			yield '{"progress":1}\n';
			await iteratorFinished;
		})();
		const command = Command.create<Record<string, never>, unknown>({
			path: "search/getIndexingProgress",
			kind: ResponseKind.stream,
			do: async () => ({ mime: "application/x-ndjson", iterator }),
			params: () => ({}),
		});

		const response = await Promise.race([
			request(command),
			new Promise<"timeout">((resolve) => setTimeout(() => resolve("timeout"), 50)),
		]);

		expect(response).toBeInstanceOf(Response);
		if (!(response instanceof Response)) return;
		expect(response.headers.get("Content-Type")).toBe("application/x-ndjson");
		const reader = response.body.getReader();
		const firstChunk = await reader.read();
		expect(new TextDecoder().decode(firstChunk.value)).toBe('{"progress":1}\n');
		finishIterator();
		await reader.cancel();
	});
});

describe("DocPortal api, the agent", () => {
	const agentCommand = (path: string) =>
		Command.create<Record<string, never>, unknown>({
			path,
			kind: ResponseKind.json,
			do: async () => ({}),
			params: () => ({}),
		});

	test.each([
		"agent/secrets/list",
		"agent/secrets/set",
		"agent/browser/navigate",
		"agent/message/transcribeAudio",
		"agent/session/context",
	])("hides %s from the portal", async (commandPath) => {
		const command = agentCommand(commandPath);
		const run = jest.spyOn(command, "do");

		const response = await request(command);

		expect(response.status).toBe(404);
		expect(run).not.toHaveBeenCalled();
	});

	const sendMessage = async (user: unknown, remoteAddress: string, forwardedFor?: string) =>
		(await request(agentCommand("agent/message/send"), { user, remoteAddress, forwardedFor })).status;

	const exhaustLimit = async (user: unknown, remoteAddress: string, forwardedFor?: string) => {
		for (let i = 0; i < 10; i++) expect(await sendMessage(user, remoteAddress, forwardedFor)).toBe(200);
		expect(await sendMessage(user, remoteAddress, forwardedFor)).toBe(429);
	};

	afterEach(() => {
		delete process.env.TRUSTED_PROXY_HOPS;
		delete process.env.AGENT_ALLOW_ANONYMOUS;
	});

	test("blocks anonymous agent commands by default and preserves Set-Cookie", async () => {
		const command = agentCommand("agent/message/send");
		const run = jest.spyOn(command, "do");

		const response = await request(command, {
			user: { isLogged: false },
			onFromNode: (res) => res.setHeader("Set-Cookie", "user=; Max-Age=0"),
		});

		expect(response.status).toBe(401);
		expect(response.headers.get("Set-Cookie")).toBe("user=; Max-Age=0");
		expect(run).not.toHaveBeenCalled();
	});

	test("allows anonymous healthcheck request to reach its command by default", async () => {
		const command = agentCommand("agent/docportal/healthcheck");
		const run = jest.spyOn(command, "do");

		const response = await request(command, { user: { isLogged: false } });

		expect(response.status).toBe(200);
		expect(run).toHaveBeenCalledTimes(1);
	});

	test("limits anonymous agent messages by the socket address when no proxy is trusted", async () => {
		process.env.AGENT_ALLOW_ANONYMOUS = "true";
		await exhaustLimit({ isLogged: false }, "10.0.0.1", "1.1.1.1");

		expect(await sendMessage({ isLogged: false }, "10.0.0.1", "8.8.8.8")).toBe(429);
		expect(await sendMessage({ isLogged: false }, "10.0.0.2")).toBe(200);
	});

	test("limits anonymous agent messages by the address the trusted proxy appended", async () => {
		process.env.AGENT_ALLOW_ANONYMOUS = "true";
		process.env.TRUSTED_PROXY_HOPS = "1";
		await exhaustLimit({ isLogged: false }, "10.0.0.3", "1.1.1.1, 2.2.2.2");

		expect(await sendMessage({ isLogged: false }, "10.0.0.3", "9.9.9.9, 2.2.2.2")).toBe(429);
		expect(await sendMessage({ isLogged: false }, "10.0.0.3", "2.2.2.2, 3.3.3.3")).toBe(200);
	});

	test("skips the addresses appended by every trusted proxy", async () => {
		process.env.AGENT_ALLOW_ANONYMOUS = "true";
		process.env.TRUSTED_PROXY_HOPS = "2";
		await exhaustLimit({ isLogged: false }, "10.0.0.5", "4.4.4.4, 5.5.5.5, 10.1.1.1");

		expect(await sendMessage({ isLogged: false }, "10.0.0.5", "6.6.6.6, 5.5.5.5, 10.1.1.2")).toBe(429);
	});

	test("limits a logged-in reader by user, not by the shared address", async () => {
		await exhaustLimit({ isLogged: true, info: { id: "alice" } }, "10.0.0.4");

		expect(await sendMessage({ isLogged: true, info: { id: "bob" } }, "10.0.0.4")).toBe(200);
	});
});
