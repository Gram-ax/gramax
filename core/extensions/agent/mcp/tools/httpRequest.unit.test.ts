/**
 * @jest-environment node
 */

import { MCP_PROMPT_MAP } from "../../prompts/mcpPromptMap";
import { AgentFileHandler } from "../parser/agentFileHandler";
import type { ToolExecutionContext } from "../tool";
import { runHttpRequest } from "./httpRequest";

jest.mock("@app/resolveModule/env", () => ({
	...jest.requireActual("@app/resolveModule/env"),
	getExecutingEnvironment: jest.fn(() => "docportal"),
}));

const getExecutingEnvironment: jest.Mock = jest.requireMock("@app/resolveModule/env").getExecutingEnvironment;

const request = () =>
	runHttpRequest({ app: {}, ctx: {}, input: { url: "https://example.com" } } as unknown as ToolExecutionContext);

describe("http_request failure", () => {
	beforeEach(() => getExecutingEnvironment.mockReturnValue("web"));
	afterEach(() => jest.restoreAllMocks());

	test("explains a browser-blocked request in the web app", async () => {
		jest.spyOn(global, "fetch").mockRejectedValue(new TypeError("Failed to fetch"));

		const result = await request();

		expect(result.ok).toBe(false);
		expect(result.error).toContain("Failed to fetch");
		expect(result.error).toContain(MCP_PROMPT_MAP.httpRequest.browserBlocked);
	});

	test.each(["NetworkError when attempting to fetch resource.", "Load failed"])(
		"explains a browser-blocked request for %p",
		async (message) => {
			jest.spyOn(global, "fetch").mockRejectedValue(new TypeError(message));

			const result = await request();

			expect(result.error).toContain(MCP_PROMPT_MAP.httpRequest.browserBlocked);
		},
	);

	test("keeps a plain error for an invalid header in the web app", async () => {
		jest.spyOn(global, "fetch").mockRejectedValue(
			new TypeError("Failed to execute 'fetch' on 'Window': String contains non ISO-8859-1 code point."),
		);

		const result = await request();

		expect(result.error).not.toContain(MCP_PROMPT_MAP.httpRequest.browserBlocked);
	});

	test("keeps a plain error outside the web app", async () => {
		getExecutingEnvironment.mockReturnValue("docportal");
		jest.spyOn(global, "fetch").mockRejectedValue(new TypeError("Failed to fetch"));

		const result = await request();

		expect(result.error).toBe("HTTP request failed: Failed to fetch");
	});

	test("keeps a plain error for a timeout in the web app", async () => {
		jest.spyOn(global, "fetch").mockRejectedValue(new DOMException("timed out", "TimeoutError"));

		const result = await request();

		expect(result.error).not.toContain(MCP_PROMPT_MAP.httpRequest.browserBlocked);
	});

	test("keeps a plain error when storing a binary response fails in the web app", async () => {
		jest.spyOn(global, "fetch").mockResolvedValue(
			new Response("%PDF", { status: 200, headers: { "content-type": "application/pdf" } }),
		);
		const put = jest.fn().mockRejectedValue(new TypeError("Cannot read properties of undefined"));

		const result = await runHttpRequest({
			app: { agentManager: { sessions: { fileHandles: () => new AgentFileHandler() }, attachments: { put } } },
			ctx: {},
			sessionId: "session",
			input: { url: "https://example.com/report.pdf" },
		} as unknown as ToolExecutionContext);

		expect(put).toHaveBeenCalled();
		expect(result.error).toBe("Failed to store binary HTTP response: Cannot read properties of undefined");
	});

	test("does not save an unsuccessful binary response as an attachment", async () => {
		jest.spyOn(global, "fetch").mockResolvedValue(
			new Response("missing", {
				status: 404,
				statusText: "Not Found",
				headers: { "content-type": "application/pdf" },
			}),
		);
		const put = jest.fn();
		const result = await runHttpRequest({
			app: { agentManager: { attachments: { put } } },
			ctx: {},
			sessionId: "session",
			input: { url: "https://example.com/missing.pdf" },
		} as unknown as ToolExecutionContext);

		expect(result.ok).toBe(false);
		expect(result.error).toContain("404 Not Found");
		expect(result.error).toContain("https://example.com/missing.pdf");
		expect(put).not.toHaveBeenCalled();
	});
});
