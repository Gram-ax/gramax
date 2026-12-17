#!/usr/bin/env bun
/**
 * A stand-in for ges-ai, the AI server GES Cloud proxies the agent's chat to in e2e runs.
 *
 *   bun scripts/fake-ges-ai.ts
 *
 *   GES_E2E_AI_PORT  port to listen on (default 8091); GES gets http://127.0.0.1:<port> as AI_SERVER_URL
 *
 * It offers the models of `ges-cloud-ai-models.ts` through the ai-agent plugin. How it answers a request is chosen by
 * the scenario named in the user's messages (`E2E_AI_SCENARIOS`): every worker's specs share it, so no switch of its
 * own decides. The requests it received are kept in memory for the run and listed at GET /e2e/chat-requests.
 *
 * It speaks HTTP/1.1 over a raw TCP socket, one request per connection: a broken stream is a socket closed in the middle
 * of a chunked body, and a request GES drops is a socket GES closes, whatever the Bun version does with a stream error
 * or a request's abort signal. Every chat request logs what happened to its socket.
 */
import type { Socket } from "bun";
import {
	E2E_AI_MODEL_LIST,
	E2E_AI_PARTIAL_ANSWER,
	E2E_AI_SCENARIOS,
	E2E_AI_UPSTREAM_FAILURE,
	type E2eAiChatRequest,
	type E2eAiModel,
	type E2eAiScenario,
	e2eAiAnswer,
} from "./ges-cloud-ai-models";

type ChatMessage = { role?: unknown; content?: unknown };
type ChatRequest = { model?: unknown; messages?: unknown; tools?: unknown; reasoning_effort?: unknown };
type HttpRequest = { method: string; path: string; body: string };
type Connection = { buffer: Buffer; handled: boolean; onClose?: () => void };
type FakeSocket = Socket<Connection>;

const PORT = Number(process.env.GES_E2E_AI_PORT ?? 8091);
// The plugin version from which GES routes a chat by the protocol of its model: /aiagent/chat/chat/completions.
const AI_AGENT_PLUGIN = { name: "@ics/modulith-ai-agent", version: "0.0.2" };
const HEADERS_END = "\r\n\r\n";
const REASONS: Record<number, string> = {
	200: "OK",
	400: "Bad Request",
	404: "Not Found",
	500: "Internal Server Error",
};
// Each chat gets a title of its own, so the history tells them apart.
const chatTitle = (userText: string) => `E2E title: ${userText.slice(0, 80)}`;

const chatRequests: E2eAiChatRequest[] = [];

const log = (message: string) => console.log(`${new Date().toISOString()} fake ges-ai ${message}`);

const textOf = (content: unknown): string => {
	if (typeof content === "string") return content;
	if (!Array.isArray(content)) return "";
	return content.map((part) => (typeof part?.text === "string" ? part.text : "")).join("");
};

const userTextOf = (messages: unknown): string =>
	(Array.isArray(messages) ? (messages as ChatMessage[]) : [])
		.filter((message) => message.role === "user")
		.map((message) => textOf(message.content))
		.join("\n");

const scenarioOf = (userText: string): E2eAiScenario => {
	let scenario: E2eAiScenario = "answer";
	let position = -1;
	for (const [name, marker] of Object.entries(E2E_AI_SCENARIOS) as [E2eAiScenario, string][]) {
		const found = userText.lastIndexOf(marker);
		if (found > position) [scenario, position] = [name, found];
	}
	return scenario;
};

/** The request once its headers and its Content-Length body have arrived; undefined while they have not. */
const parseRequest = (buffer: Buffer): HttpRequest | undefined => {
	const headersEnd = buffer.indexOf(HEADERS_END);
	if (headersEnd < 0) return undefined;
	const [requestLine, ...headerLines] = buffer.subarray(0, headersEnd).toString("latin1").split("\r\n");
	const [method, target] = requestLine.split(" ");
	const lengthHeader = headerLines.find((line) => line.toLowerCase().startsWith("content-length:"));
	const length = lengthHeader ? Number(lengthHeader.slice(lengthHeader.indexOf(":") + 1).trim()) : 0;
	const bodyStart = headersEnd + HEADERS_END.length;
	if (buffer.length < bodyStart + length) return undefined;
	const path = new URL(target, "http://fake").pathname;
	return { method, path, body: buffer.subarray(bodyStart, bodyStart + length).toString("utf8") };
};

const head = (status: number, headers: Record<string, string>) =>
	`HTTP/1.1 ${status} ${REASONS[status]}\r\n${Object.entries(headers)
		.map(([name, value]) => `${name}: ${value}\r\n`)
		.join("")}Connection: close\r\n\r\n`;

const send = (socket: FakeSocket, status: number, contentType: string, body: string) => {
	socket.write(head(status, { "Content-Type": contentType, "Content-Length": String(Buffer.byteLength(body)) }));
	socket.write(body);
	socket.end();
};

const sendJson = (socket: FakeSocket, status: number, body: unknown) =>
	send(socket, status, "application/json", JSON.stringify(body));

const SSE_HEADERS = { "Content-Type": "text/event-stream", "Cache-Control": "no-cache" };
const sseEvent = (event: object) => `data: ${JSON.stringify(event)}\n\n`;
const chunk = (data: string) => `${Buffer.byteLength(data).toString(16)}\r\n${data}\r\n`;

const contentChunk = (id: string, content: string, finishReason: string | null) => ({
	id,
	object: "chat.completion.chunk",
	choices: [{ index: 0, delta: { content }, finish_reason: finishReason }],
});

// The usage chunk is what GES charges the organization's AI wallet by.
const sendCompletion = (socket: FakeSocket, content: string) => {
	const id = `e2e-${crypto.randomUUID()}`;
	const usage = { prompt_tokens: 100, completion_tokens: 10, total_tokens: 110 };
	const body = [
		sseEvent(contentChunk(id, content, "stop")),
		sseEvent({ id, object: "chat.completion.chunk", choices: [], usage }),
		"data: [DONE]\n\n",
	].join("");
	socket.write(head(200, { ...SSE_HEADERS, "Content-Length": String(Buffer.byteLength(body)) }));
	socket.write(body);
	socket.end();
};

// A chunked body with no terminating chunk, cut off by a reset: no client reads it as a complete answer.
const sendBrokenStream = (socket: FakeSocket, received: E2eAiChatRequest, id: number) => {
	socket.write(head(200, { ...SSE_HEADERS, "Transfer-Encoding": "chunked" }));
	socket.write(chunk(sseEvent(contentChunk(`e2e-${crypto.randomUUID()}`, E2E_AI_PARTIAL_ANSWER, null))));
	socket.flush();
	log(`chat #${id} ${received.scenario}: partial answer sent`);
	setTimeout(() => {
		log(`chat #${id} ${received.scenario}: socket reset by the fake`);
		socket.terminate();
	}, 100);
};

const answerChat = (socket: FakeSocket, received: E2eAiChatRequest, model: E2eAiModel, id: number) => {
	switch (received.scenario) {
		case "http500":
			return sendJson(socket, 500, { error: { message: E2E_AI_UPSTREAM_FAILURE } });
		case "brokenStream":
			return sendBrokenStream(socket, received, id);
		case "noAnswer":
			// Nothing is written: the request stays open until GES closes the socket.
			return;
		case "answer":
			return sendCompletion(socket, received.withTools ? e2eAiAnswer(model) : chatTitle(received.user));
	}
};

let lastChatId = 0;

const chat = (socket: FakeSocket, request: HttpRequest) => {
	const body = JSON.parse(request.body) as ChatRequest;
	const model = E2E_AI_MODEL_LIST.find(({ id }) => id === body.model);
	if (!model) return sendJson(socket, 400, { error: `unknown model ${String(body.model)}` });

	const user = userTextOf(body.messages);
	const received: E2eAiChatRequest = {
		model: model.id,
		user,
		// The chat's title is asked for without tools; every step of the conversation carries them.
		withTools: Array.isArray(body.tools) && body.tools.length > 0,
		reasoningEffort: typeof body.reasoning_effort === "string" ? body.reasoning_effort : undefined,
		scenario: scenarioOf(user),
		aborted: false,
	};
	chatRequests.push(received);
	const id = ++lastChatId;
	log(`chat #${id} ${received.scenario}: received, model ${model.id}, ${received.withTools ? "step" : "title"}`);

	// The fake never closes a no-answer socket, so its close is GES dropping the request.
	socket.data.onClose = () => {
		if (received.scenario === "noAnswer") received.aborted = true;
		log(`chat #${id} ${received.scenario}: socket closed`);
	};
	answerChat(socket, received, model, id);
};

const catalogModel = ({ id, name, title, reasoning }: E2eAiModel) => ({
	id,
	name,
	title,
	type: "openai",
	description: "",
	metadata: reasoning ? { reasoning: { values: reasoning, default: reasoning[0] } } : {},
});

const route = (socket: FakeSocket, request: HttpRequest) => {
	const key = `${request.method} ${request.path}`;
	if (key === "GET /health") return send(socket, 200, "text/plain", "ok");
	if (key === "GET /plugins") return sendJson(socket, 200, [AI_AGENT_PLUGIN]);
	if (key === "GET /aiagent/info") return sendJson(socket, 200, { models: E2E_AI_MODEL_LIST.map(catalogModel) });
	if (key === "GET /aiagent/healthcheck") return sendJson(socket, 200, { type: "ok" });
	if (key === "GET /aiagent/healthcheck/models") {
		const models = E2E_AI_MODEL_LIST.map(({ id, name }) => ({
			id,
			name,
			type: "openai",
			healthcheckType: "passive",
			status: "healthy",
			health: [{ type: "passive", status: "ok" }],
		}));
		return sendJson(socket, 200, { status: "healthy", models });
	}
	if (key === "POST /aiagent/chat/chat/completions") return chat(socket, request);
	if (key === "GET /e2e/chat-requests") return sendJson(socket, 200, chatRequests);
	return sendJson(socket, 404, { error: "not_found" });
};

Bun.listen<Connection>({
	hostname: "127.0.0.1",
	port: PORT,
	socket: {
		open(socket) {
			socket.data = { buffer: Buffer.alloc(0), handled: false };
		},
		data(socket, data) {
			if (socket.data.handled) return;
			socket.data.buffer = Buffer.concat([socket.data.buffer, data]);
			const request = parseRequest(socket.data.buffer);
			if (!request) return;
			socket.data.handled = true;
			try {
				route(socket, request);
			} catch (error) {
				log(`${request.method} ${request.path} failed: ${error instanceof Error ? error.message : error}`);
				sendJson(socket, 500, { error: "fake_failed" });
			}
		},
		close(socket) {
			socket.data.onClose?.();
		},
		error(_socket, error) {
			log(`socket error: ${error.message}`);
		},
	},
});

log(`listens on 127.0.0.1:${PORT}`);
