import type { Page, Route } from "@playwright/test";
import { buildSseBody, buildSseStop } from "@web/tests/features/agent/mocks/sse";

/**
 * The model behind the agent chat, played by the spec.
 *
 * The stand's GES has no AI server, and the chat asks GES three things: whether the agent is alive, which
 * models it offers, and — from the agent that runs inside the web app — each step of a conversation. All
 * three are answered here, and every request to the model is kept, so a spec reads what the agent was told.
 */

type ModelMessage = { role: string; content: unknown };
type ModelRequest = { messages?: ModelMessage[]; tools?: unknown[] };

const HEALTHCHECK = "**/ai-agent/healthcheck";
const MODELS = "**/ai-agent/models";
const CHAT = "**/ai-agent/chat";

const MODEL = {
	id: "e2e-model",
	name: "e2e-model",
	title: "E2E model",
	type: "openai",
	protocol: "openai-completions",
	reasoningPick: { available: false },
};

const textOf = (content: unknown): string => (typeof content === "string" ? content : JSON.stringify(content));

/** One step of a conversation as the model received it: the system prompt and the messages of the user. */
export class ModelTurn {
	constructor(private _request: ModelRequest) {}

	private _texts(role: string): string {
		return (this._request.messages ?? [])
			.filter((message) => message.role === role)
			.map((message) => textOf(message.content))
			.join("\n\n");
	}

	get system(): string {
		return this._texts("system");
	}

	get user(): string {
		return this._texts("user");
	}
}

export type AgentModel = {
	/** The conversation steps sent so far; the request that only names the chat carries no tools and is left out. */
	turns: () => ModelTurn[];
	/** What the model answers from now on. */
	answer: (text: string) => void;
	stop: () => Promise<void>;
};

export const playAgentModel = async (page: Page): Promise<AgentModel> => {
	const requests: ModelRequest[] = [];
	let answer = "E2E model answer.";

	const healthcheck = (route: Route) => route.fulfill({ json: { type: "ok" } });
	const models = (route: Route) => route.fulfill({ json: { models: [MODEL], modelPickAvailable: false } });
	const chat = async (route: Route) => {
		const request = route.request().postDataJSON() as ModelRequest | null;
		if (request) requests.push(request);
		await route.fulfill({
			status: 200,
			contentType: "text/event-stream",
			body: buildSseBody([buildSseStop(answer)]),
		});
	};

	await page.route(HEALTHCHECK, healthcheck);
	await page.route(MODELS, models);
	await page.route(CHAT, chat);

	return {
		turns: () => requests.filter((request) => request.tools?.length).map((request) => new ModelTurn(request)),
		answer: (text) => {
			answer = text;
		},
		stop: async () => {
			await page.unroute(HEALTHCHECK, healthcheck);
			await page.unroute(MODELS, models);
			await page.unroute(CHAT, chat);
		},
	};
};
