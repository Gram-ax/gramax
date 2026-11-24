import type { CommandTree } from "@app/commands";
import type Application from "@app/types/Application";
import type Context from "@core/Context/Context";
import type { AgentEvent } from "../../core/events";
import type { ToolDefinition } from "../../mcp/tool";
import type { AgentLlmAdapter } from "../agentLlmAdapter";
import { agentLlmConfig } from "../agentLlmConfig";
import type {
	AgentLlmImage,
	AgentLlmRequestBody,
	ChatCompletionMessage,
	ChatCompletionToolDefinition,
} from "../agentLlmContracts";
import type { AgentLlmMapper } from "../agentLlmMapper";
import { type AgentLlmMessageBuilder, type LlmToolCallSpec, walkAgentEvents } from "../agentLlmMessageBuilder";

class OpenAiMessageBuilder implements AgentLlmMessageBuilder<ChatCompletionMessage[]> {
	private _system: ChatCompletionMessage | undefined;
	private _messages: ChatCompletionMessage[] = [];

	pushSystem(content: string): void {
		this._system = { role: "system", content };
	}

	pushUser(content: string): void {
		this._messages.push({ role: "user", content });
	}

	pushAssistant(content: string | null, reasoningContent: string | undefined, toolCalls: LlmToolCallSpec[]): void {
		const message: ChatCompletionMessage = { role: "assistant", content };
		if (reasoningContent) message.reasoning_content = reasoningContent;
		if (toolCalls.length) {
			message.tool_calls = toolCalls.map((tc) => ({
				id: tc.id,
				type: "function" as const,
				function: { name: tc.name, arguments: tc.argumentsJson },
			}));
		}
		this._messages.push(message);
	}

	pushToolResult(toolCallId: string, content: string): void {
		this._messages.push({ role: "tool", tool_call_id: toolCallId, content });
	}

	reset(): void {
		this._messages = [];
	}

	build(): ChatCompletionMessage[] {
		return this._system ? [this._system, ...this._messages] : [...this._messages];
	}
}

export class OpenAiAgentLlmEventMapper implements AgentLlmMapper {
	toolsToLlmFormat(tools: ToolDefinition[]): ChatCompletionToolDefinition[] {
		return tools.map((tool) => ({
			type: "function" as const,
			function: {
				name: tool.name,
				description: tool.description,
				parameters: {
					type: "object",
					properties: tool.inputSchema.properties ?? {},
					...(tool.inputSchema.required?.length ? { required: tool.inputSchema.required } : {}),
					additionalProperties: tool.inputSchema.additionalProperties ?? false,
				},
			},
		}));
	}

	async eventsToMessages(
		app: Application,
		ctx: Context,
		commands: CommandTree,
		events: AgentEvent[],
		catalogName?: string,
		trailingUserText?: string,
	): Promise<ChatCompletionMessage[]> {
		return walkAgentEvents(app, ctx, commands, events, catalogName, new OpenAiMessageBuilder(), trailingUserText);
	}

	async buildRequestBody(
		app: Application,
		ctx: Context,
		commands: CommandTree,
		events: AgentEvent[],
		tools: ToolDefinition[] | undefined,
		catalogName: string | undefined,
		adapter: AgentLlmAdapter,
		trailingUserText?: string,
	): Promise<AgentLlmRequestBody> {
		const messages = await this.eventsToMessages(app, ctx, commands, events, catalogName, trailingUserText);
		const body: Record<string, unknown> = {
			model: adapter.model ?? agentLlmConfig.model,
			messages,
			stream: true,
			stream_options: { include_usage: true },
		};
		if (adapter.reasoningEffort) body.reasoning_effort = adapter.reasoningEffort;
		if (tools?.length) {
			body.tools = this.toolsToLlmFormat(tools);
			body.tool_choice = "auto";
		}
		return { body };
	}

	buildSimpleRequestBody(adapter: AgentLlmAdapter, systemPrompt: string, userText: string): AgentLlmRequestBody {
		const messages: ChatCompletionMessage[] = [
			{ role: "system", content: systemPrompt },
			{ role: "user", content: userText },
		];
		return {
			body: {
				model: adapter.model ?? agentLlmConfig.model,
				messages,
				stream: true,
				stream_options: { include_usage: true },
			},
		};
	}

	buildImageRequestBody(adapter: AgentLlmAdapter, userText: string, images: AgentLlmImage[]): AgentLlmRequestBody {
		return {
			body: {
				model: adapter.model ?? agentLlmConfig.model,
				messages: [
					{
						role: "user",
						content: [
							{ type: "text", text: userText },
							...images.map(({ mime, base64 }) => ({
								type: "image_url",
								image_url: { url: `data:${mime};base64,${base64}` },
							})),
						],
					},
				],
				stream: true,
				stream_options: { include_usage: true },
			},
		};
	}
}
