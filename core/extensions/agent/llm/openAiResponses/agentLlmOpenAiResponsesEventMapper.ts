import type { CommandTree } from "@app/commands";
import type Application from "@app/types/Application";
import type Context from "@core/Context/Context";
import type { AgentEvent } from "../../core/events";
import type { ToolDefinition } from "../../mcp/tool";
import type { AgentLlmAdapter } from "../agentLlmAdapter";
import { agentLlmConfig } from "../agentLlmConfig";
import type { AgentLlmImage, AgentLlmRequestBody } from "../agentLlmContracts";
import type { AgentLlmMapper } from "../agentLlmMapper";
import { type AgentLlmMessageBuilder, type LlmToolCallSpec, walkAgentEvents } from "../agentLlmMessageBuilder";
import type { ResponsesInputItem, ResponsesTool } from "./agentLlmOpenAiResponsesFormat";

type ResponsesConversation = { instructions?: string; input: ResponsesInputItem[] };

class OpenAiResponsesMessageBuilder implements AgentLlmMessageBuilder<ResponsesConversation> {
	private _instructions: string | undefined;
	private _input: ResponsesInputItem[] = [];

	pushSystem(content: string): void {
		this._instructions = content;
	}

	pushUser(content: string): void {
		this._input.push({ role: "user", content });
	}

	pushAssistant(content: string | null, _reasoningContent: string | undefined, toolCalls: LlmToolCallSpec[]): void {
		if (content) this._input.push({ role: "assistant", content });
		for (const call of toolCalls) {
			this._input.push({
				type: "function_call",
				call_id: call.id,
				name: call.name,
				arguments: call.argumentsJson,
			});
		}
	}

	pushToolResult(toolCallId: string, content: string): void {
		this._input.push({ type: "function_call_output", call_id: toolCallId, output: content });
	}

	reset(): void {
		this._input = [];
	}

	build(): ResponsesConversation {
		return { instructions: this._instructions, input: [...this._input] };
	}
}

export class OpenAiResponsesLlmEventMapper implements AgentLlmMapper {
	// Responses enables strict schemas by default, which our tool schemas with optional fields do not satisfy.
	toolsToLlmFormat(tools: ToolDefinition[]): ResponsesTool[] {
		return tools.map((tool) => ({
			type: "function" as const,
			name: tool.name,
			description: tool.description,
			parameters: {
				type: "object",
				properties: tool.inputSchema.properties ?? {},
				...(tool.inputSchema.required?.length ? { required: tool.inputSchema.required } : {}),
				additionalProperties: tool.inputSchema.additionalProperties ?? false,
			},
			strict: false as const,
		}));
	}

	async eventsToConversation(
		app: Application,
		ctx: Context,
		commands: CommandTree,
		events: AgentEvent[],
		catalogName?: string,
		trailingUserText?: string,
	): Promise<ResponsesConversation> {
		return walkAgentEvents(
			app,
			ctx,
			commands,
			events,
			catalogName,
			new OpenAiResponsesMessageBuilder(),
			trailingUserText,
		);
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
		const { instructions, input } = await this.eventsToConversation(
			app,
			ctx,
			commands,
			events,
			catalogName,
			trailingUserText,
		);
		const body: Record<string, unknown> = {
			model: adapter.model ?? agentLlmConfig.model,
			input,
			stream: true,
			store: false,
		};
		if (instructions) body.instructions = instructions;
		if (adapter.reasoningEffort) body.reasoning = { effort: adapter.reasoningEffort };
		if (tools?.length) {
			body.tools = this.toolsToLlmFormat(tools);
			body.tool_choice = "auto";
		}
		return { body };
	}

	buildSimpleRequestBody(adapter: AgentLlmAdapter, systemPrompt: string, userText: string): AgentLlmRequestBody {
		const input: ResponsesInputItem[] = [{ role: "user", content: userText }];
		return {
			body: {
				model: adapter.model ?? agentLlmConfig.model,
				instructions: systemPrompt,
				input,
				stream: true,
				store: false,
			},
		};
	}

	buildImageRequestBody(adapter: AgentLlmAdapter, userText: string, images: AgentLlmImage[]): AgentLlmRequestBody {
		return {
			body: {
				model: adapter.model ?? agentLlmConfig.model,
				input: [
					{
						role: "user",
						content: [
							{ type: "input_text", text: userText },
							...images.map(({ mime, base64 }) => ({
								type: "input_image",
								image_url: `data:${mime};base64,${base64}`,
							})),
						],
					},
				],
				stream: true,
				store: false,
			},
		};
	}
}
