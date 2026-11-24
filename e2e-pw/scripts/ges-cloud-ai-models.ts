/**
 * The models the fake ges-ai of the GES Cloud e2e offers. GES lists only the models priced in its `ai_models`, so the
 * seed prices the same codes. Plain data: the Bun scripts and Playwright's Node fixtures both import it.
 */
export interface E2eAiModel {
	/** What the web app sends as `model`, and GES matches against the catalog. */
	id: string;
	/** The code GES prices the model by. */
	name: string;
	/** What the model menu of the chat shows. */
	title: string;
	/** The reasoning efforts the model offers, the first one by default. */
	reasoning?: string[];
}

export const E2E_AI_MODELS = {
	a: { id: "e2e-1", name: "e2e-model-a", title: "E2E Model A" },
	b: { id: "e2e-2", name: "e2e-model-b", title: "E2E Model B" },
	reasoning: { id: "e2e-3", name: "e2e-model-r", title: "E2E Model R", reasoning: ["low", "high"] },
} satisfies Record<string, E2eAiModel>;

/** The catalog order: the chat starts on the first model. */
export const E2E_AI_MODEL_LIST: readonly E2eAiModel[] = [E2E_AI_MODELS.a, E2E_AI_MODELS.b, E2E_AI_MODELS.reasoning];

/**
 * How the fake model answers a request: the last scenario named in the user's messages wins, so a message sent after
 * a failed one names `answer` to be answered although the failed one stays in the history.
 */
export const E2E_AI_SCENARIOS = {
	/** Answers at once, naming the model. Also what a request with no scenario gets. */
	answer: "[e2e:answer]",
	/** Answers HTTP 500, as an AI server that fails does. */
	http500: "[e2e:http-500]",
	/** Sends the beginning of an answer and drops the connection. */
	brokenStream: "[e2e:broken-stream]",
	/** Never answers, until the request is cancelled. */
	noAnswer: "[e2e:no-answer]",
} as const;

export type E2eAiScenario = keyof typeof E2E_AI_SCENARIOS;

/** One request as the fake model received it. */
export type E2eAiChatRequest = {
	/** The model's id. */
	model: string;
	/** The text of the user's messages. */
	user: string;
	/** A step of a conversation carries the agent's tools; the request for the chat's title carries none. */
	withTools: boolean;
	reasoningEffort?: string;
	scenario: E2eAiScenario;
	/** GES dropped the request before the fake answered it. */
	aborted: boolean;
};

export const E2E_AI_UPSTREAM_FAILURE = "E2E upstream failure";
export const E2E_AI_PARTIAL_ANSWER = "E2E partial answer";

/** The answer of the fake model to a step of a conversation. */
export const e2eAiAnswer = (model: E2eAiModel) => `E2E answer from ${model.title}`;
