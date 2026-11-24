import { agentConfig } from "../core/agentConfig";
import { AgentError, AgentErrorType } from "../core/agentError";
import type { AgentLlmAdapter } from "./agentLlmAdapter";
import { AgentLlmChat } from "./agentLlmChat";
import type { AgentLlmRequestBody, ChatIterationResult } from "./agentLlmContracts";
import type { AgentLlmProtocol } from "./agentLlmProtocol";

jest.mock("@app/resolveModule/env", () => ({ getExecutingEnvironment: () => "web" }));
jest.mock("@app/resolveModule/frontend", () => jest.fn());

const EMPTY: ChatIterationResult = { content: null, finish_reason: null };
const ANSWER: ChatIterationResult = { content: "answer", finish_reason: "stop" };

const streamWithResults = async (results: ChatIterationResult[]) => {
	const collectStreamResult = jest.fn();
	for (const result of results) collectStreamResult.mockResolvedValueOnce(result);
	const protocol = { createStreamHandler: () => ({ collectStreamResult }) } as unknown as AgentLlmProtocol;
	const adapter = {
		endpoint: { kind: "direct" },
		url: "https://llm.example.com",
		isAuthenticationConfigured: () => true,
		getHeaders: () => ({}),
	} as unknown as AgentLlmAdapter;
	Object.assign(global, { fetch: jest.fn(async () => ({ ok: true, body: {} }) as Response) });

	const result = new AgentLlmChat(protocol).streamIteration(adapter, { body: {} } as AgentLlmRequestBody, () => {});
	return { result, attempts: () => collectStreamResult.mock.calls.length };
};

describe("AgentLlmChat.streamIteration", () => {
	it("retries an empty response and returns the next answer", async () => {
		const { result, attempts } = await streamWithResults([EMPTY, { content: "  ", finish_reason: "stop" }, ANSWER]);

		await expect(result).resolves.toEqual(ANSWER);
		expect(attempts()).toBe(3);
	});

	it("returns a response with tool calls without retrying", async () => {
		const toolCall: ChatIterationResult = {
			content: null,
			tool_calls: [{ id: "call", type: "function", function: { name: "read", arguments: "{}" } }],
			finish_reason: "tool_calls",
		};
		const { result, attempts } = await streamWithResults([toolCall]);

		await expect(result).resolves.toEqual(toolCall);
		expect(attempts()).toBe(1);
	});

	it("throws once the retries run out", async () => {
		const { result, attempts } = await streamWithResults(
			Array.from({ length: agentConfig.emptyResponseRetries + 1 }, () => EMPTY),
		);

		await expect(result).rejects.toMatchObject({ errorType: AgentErrorType.EmptyResponse });
		expect(attempts()).toBe(agentConfig.emptyResponseRetries + 1);
	});

	it("names the finish reason of every empty attempt", async () => {
		const retries = agentConfig.emptyResponseRetries;
		const reasons = [...Array.from({ length: retries }, () => "length"), null];
		const { result } = await streamWithResults(reasons.map((finish_reason) => ({ content: null, finish_reason })));

		await expect(result).rejects.toThrow(
			`Empty response from model after ${retries + 1} attempts, finish_reason: ${"length, ".repeat(retries)}none`,
		);
	});
});

describe("AgentLlmChat.streamIteration transient errors", () => {
	const transientErrorRetries = agentConfig.transientErrorRetries;
	const okResponse = { ok: true, status: 200, body: {} } as Response;
	const streamBroken = () => new AgentError(AgentErrorType.NetworkError, "network error");
	const errorResponse = (status: number, body: string) =>
		({ ok: false, status, statusText: "", text: async () => body }) as Response;

	beforeEach(() => {
		agentConfig.transientRetryBaseDelayMs = 0;
	});

	const run = (options: {
		fetchResults: (Response | Error)[];
		streamResults?: (ChatIterationResult | Error | ((onDelta: (piece: string) => void) => never))[];
		signal?: AbortSignal;
		endpointKind?: string;
	}) => {
		const fetchMock = jest.fn();
		for (const r of options.fetchResults) {
			if (r instanceof Error) fetchMock.mockRejectedValueOnce(r);
			else fetchMock.mockResolvedValueOnce(r);
		}
		const collectStreamResult = jest.fn();
		for (const r of options.streamResults ?? []) {
			if (r instanceof Error) collectStreamResult.mockRejectedValueOnce(r);
			else if (typeof r === "function")
				collectStreamResult.mockImplementationOnce(async (_body, onDelta: (piece: string) => void) =>
					r(onDelta),
				);
			else collectStreamResult.mockResolvedValueOnce(r);
		}
		const protocol = {
			createStreamHandler: () => ({ collectStreamResult }),
			isBalanceExhausted: () => false,
		} as unknown as AgentLlmProtocol;
		const adapter = {
			endpoint: { kind: options.endpointKind ?? "direct" },
			url: "https://llm.example.com",
			isAuthenticationConfigured: () => true,
			getHeaders: () => ({}),
		} as unknown as AgentLlmAdapter;
		Object.assign(global, { fetch: fetchMock });

		const result = new AgentLlmChat(protocol).streamIteration(
			adapter,
			{ body: {} } as AgentLlmRequestBody,
			() => {},
			options.signal,
		);
		return { result, requests: () => fetchMock.mock.calls.length };
	};

	it("retries when the request fails before a response", async () => {
		const { result, requests } = run({
			fetchResults: [new TypeError("Load failed"), new TypeError("Failed to fetch"), okResponse],
			streamResults: [ANSWER],
		});

		await expect(result).resolves.toEqual(ANSWER);
		expect(requests()).toBe(3);
	});

	it("retries a 5xx response from a proxy", async () => {
		const { result, requests } = run({
			fetchResults: [errorResponse(502, '{"error":"socket hang up"}'), okResponse],
			streamResults: [ANSWER],
		});

		await expect(result).resolves.toEqual(ANSWER);
		expect(requests()).toBe(2);
	});

	it("retries a stream that breaks before any content", async () => {
		const { result, requests } = run({
			fetchResults: [okResponse, okResponse],
			streamResults: [streamBroken(), ANSWER],
		});

		await expect(result).resolves.toEqual(ANSWER);
		expect(requests()).toBe(2);
	});

	it("does not retry a stream that breaks after content was shown", async () => {
		const { result, requests } = run({
			fetchResults: [okResponse],
			streamResults: [
				(onDelta) => {
					onDelta("Hel");
					throw streamBroken();
				},
			],
		});

		await expect(result).rejects.toMatchObject({ errorType: AgentErrorType.NetworkError });
		expect(requests()).toBe(1);
	});

	it("gives up on a 5xx response with the server's message", async () => {
		const { result, requests } = run({
			fetchResults: Array.from({ length: transientErrorRetries + 1 }, () =>
				errorResponse(529, '{"error":{"message":"Overloaded"}}'),
			),
		});

		await expect(result).rejects.toMatchObject({
			errorType: AgentErrorType.ModelOverloaded,
			message: "Overloaded",
		});
		expect(requests()).toBe(transientErrorRetries + 1);
	});

	it("does not retry when the AI server is not configured in GES", async () => {
		const { result, requests } = run({
			fetchResults: [errorResponse(503, '{"error":"ai_not_configured"}')],
			endpointKind: "enterprise",
		});

		await expect(result).rejects.toMatchObject({
			errorType: AgentErrorType.AiNotConfigured,
			message: "ai_not_configured",
		});
		expect(requests()).toBe(1);
	});

	it("does not retry a malformed stream", async () => {
		const malformed = new SyntaxError("Unexpected token");
		const { result, requests } = run({ fetchResults: [okResponse], streamResults: [malformed] });

		await expect(result).rejects.toBe(malformed);
		expect(requests()).toBe(1);
	});

	it("does not retry a 4xx response", async () => {
		const { result, requests } = run({ fetchResults: [errorResponse(400, '{"error":{"message":"bad"}}')] });

		await expect(result).rejects.toMatchObject({ errorType: AgentErrorType.Unexpected, message: "bad" });
		expect(requests()).toBe(1);
	});

	it("does not retry after the user cancelled", async () => {
		const controller = new AbortController();
		controller.abort();
		const { result, requests } = run({
			fetchResults: [new DOMException("Aborted", "AbortError")],
			signal: controller.signal,
		});

		await expect(result).rejects.toMatchObject({ errorType: AgentErrorType.NetworkError });
		expect(requests()).toBe(1);
	});

	it("gives up with a network error once the retries run out", async () => {
		const { result, requests } = run({
			fetchResults: Array.from({ length: transientErrorRetries + 1 }, () => new TypeError("fetch failed")),
		});

		await expect(result).rejects.toMatchObject({ errorType: AgentErrorType.NetworkError, message: "fetch failed" });
		expect(requests()).toBe(transientErrorRetries + 1);
	});
});
