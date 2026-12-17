import type { CommandTree } from "@app/commands";
import type Application from "@app/types/Application";
import type Context from "@core/Context/Context";
import type { AgentLlmClient } from "../llm/agentLlmClient";
import type { ChatCompletionUsage } from "../llm/agentLlmContracts";
import type { AgentLlmEndpoint } from "../llm/agentLlmEndpoint";

export type ToolExecutionResult = {
	ok: boolean;
	data?: unknown;
	error?: string;
	refreshPage?: boolean;
	navChanged?: boolean;
};

export function ok(data: unknown, opts?: { refreshPage?: boolean; navChanged?: boolean }): ToolExecutionResult {
	const refreshPage = opts?.refreshPage ?? false;
	const navChanged = opts?.navChanged ?? refreshPage;
	return { ok: true, data, error: undefined, refreshPage, navChanged };
}

export function fail(error: string, data?: unknown): ToolExecutionResult {
	return { ok: false, error, data };
}

export function normalizeDepth(value: unknown): number | undefined {
	const depth = Number(value);
	if (!Number.isFinite(depth) || depth < 1) return undefined;
	return Math.floor(depth);
}

export type ToolExecutionContext = {
	input: unknown;
	app: Application;
	ctx: Context;
	commands: CommandTree;
	sessionId?: string;
	openCatalogName?: string;
	openItemPath?: string;
	llmClient?: AgentLlmClient;
	tools: ToolDefinition[];
	onUsage?: (usage: ChatCompletionUsage) => void;
	signal?: AbortSignal;
	containsResolvedSecrets?: boolean;
};

export type ToolAvailability = {
	endpoint: AgentLlmEndpoint;
	browserAllowed: boolean;
};

export type ToolDefinition = {
	name: string;
	description: string;
	readOnly?: boolean;
	isAvailable?: (availability: ToolAvailability) => boolean;
	inputSchema: {
		type: "object";
		properties?: Record<string, unknown>;
		required?: string[];
		additionalProperties?: boolean;
	};
	execute: (context: ToolExecutionContext) => Promise<ToolExecutionResult>;
};
