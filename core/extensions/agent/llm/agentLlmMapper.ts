import type { CommandTree } from "@app/commands";
import type Application from "@app/types/Application";
import type Context from "@core/Context/Context";
import type { AgentEvent } from "../core/events";
import type { ToolDefinition } from "../mcp/tool";
import type { AgentLlmAdapter } from "./agentLlmAdapter";
import type { AgentLlmImage, AgentLlmRequestBody } from "./agentLlmContracts";

export interface AgentLlmMapper {
	buildRequestBody(
		app: Application,
		ctx: Context,
		commands: CommandTree,
		events: AgentEvent[],
		tools: ToolDefinition[] | undefined,
		catalogName: string | undefined,
		adapter: AgentLlmAdapter,
		trailingUserText?: string,
	): Promise<AgentLlmRequestBody>;

	/** A one-off system+user completion outside the event log (e.g. session title generation). */
	buildSimpleRequestBody(adapter: AgentLlmAdapter, systemPrompt: string, userText: string): AgentLlmRequestBody;

	buildImageRequestBody(adapter: AgentLlmAdapter, userText: string, images: AgentLlmImage[]): AgentLlmRequestBody;
}
