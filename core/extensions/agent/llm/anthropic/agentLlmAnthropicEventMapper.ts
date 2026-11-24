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
	AnthropicCacheControl,
	AnthropicContentBlock,
	AnthropicMessage,
	AnthropicTool,
} from "../agentLlmContracts";
import type { AgentLlmMapper } from "../agentLlmMapper";
import { type AgentLlmMessageBuilder, type LlmToolCallSpec, walkAgentEvents } from "../agentLlmMessageBuilder";

type AnthropicMessages = { system?: string; messages: AnthropicMessage[] };

const EPHEMERAL_CACHE: AnthropicCacheControl = { type: "ephemeral" };

const parseToolArguments = (argumentsJson: string): unknown => {
	try {
		return argumentsJson ? JSON.parse(argumentsJson) : {};
	} catch {
		return {};
	}
};

const toContentBlocks = (content: string | AnthropicContentBlock[]): AnthropicContentBlock[] =>
	typeof content === "string" ? (content ? [{ type: "text", text: content }] : []) : content;

// Anthropic expects strictly alternating user/assistant turns; our own message list can produce
// consecutive same-role entries (e.g. several tool results in a row), so those get merged here.
const mergeConsecutiveSameRole = (messages: AnthropicMessage[]): AnthropicMessage[] => {
	const merged: AnthropicMessage[] = [];
	for (const message of messages) {
		const last = merged[merged.length - 1];
		if (last && last.role === message.role) {
			last.content = [...toContentBlocks(last.content), ...toContentBlocks(message.content)];
			continue;
		}
		merged.push({ role: message.role, content: message.content });
	}
	return merged;
};

class AnthropicMessageBuilder implements AgentLlmMessageBuilder<AnthropicMessages> {
	private _system: string | undefined;
	private _messages: AnthropicMessage[] = [];

	pushSystem(content: string): void {
		this._system = this._system ? `${this._system}\n\n${content}` : content;
	}

	pushUser(content: string): void {
		if (!content) return;
		this._messages.push({ role: "user", content });
	}

	// Extended-thinking replay is not supported yet: past reasoning_content is dropped when building
	// subsequent requests, since we never enable Anthropic's "thinking" mode ourselves.
	pushAssistant(content: string | null, _reasoningContent: string | undefined, toolCalls: LlmToolCallSpec[]): void {
		if (!toolCalls.length) {
			if (!content) return;
			this._messages.push({ role: "assistant", content });
			return;
		}
		const blocks: AnthropicContentBlock[] = [];
		if (content) blocks.push({ type: "text", text: content });
		for (const call of toolCalls) {
			blocks.push({
				type: "tool_use",
				id: call.id,
				name: call.name,
				input: parseToolArguments(call.argumentsJson),
			});
		}
		this._messages.push({ role: "assistant", content: blocks });
	}

	pushToolResult(toolCallId: string, content: string): void {
		this._messages.push({ role: "user", content: [{ type: "tool_result", tool_use_id: toolCallId, content }] });
	}

	reset(): void {
		this._messages = [];
	}

	build(): AnthropicMessages {
		return { system: this._system, messages: mergeConsecutiveSameRole(this._messages) };
	}
}

export class AnthropicLlmEventMapper implements AgentLlmMapper {
	toolsToLlmFormat(tools: ToolDefinition[]): AnthropicTool[] {
		return tools.map((tool) => ({
			name: tool.name,
			description: tool.description,
			input_schema: {
				type: "object",
				properties: tool.inputSchema.properties ?? {},
				...(tool.inputSchema.required?.length ? { required: tool.inputSchema.required } : {}),
				additionalProperties: tool.inputSchema.additionalProperties ?? false,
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
	): Promise<AnthropicMessages> {
		return walkAgentEvents(
			app,
			ctx,
			commands,
			events,
			catalogName,
			new AnthropicMessageBuilder(),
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
		const { system, messages } = await this.eventsToMessages(
			app,
			ctx,
			commands,
			events,
			catalogName,
			trailingUserText,
		);
		const body: Record<string, unknown> = {
			model: adapter.model ?? agentLlmConfig.model,
			messages,
			max_tokens: agentLlmConfig.anthropicMaxOutputTokens,
			stream: true,
			cache_control: EPHEMERAL_CACHE,
		};
		if (system) body.system = [{ type: "text", text: system, cache_control: EPHEMERAL_CACHE }];
		if (adapter.reasoningEffort) body.output_config = { effort: adapter.reasoningEffort };
		if (tools?.length) {
			body.tools = this.toolsToLlmFormat(tools);
			body.tool_choice = { type: "auto" };
		}
		return { body };
	}

	buildSimpleRequestBody(adapter: AgentLlmAdapter, systemPrompt: string, userText: string): AgentLlmRequestBody {
		const messages: AnthropicMessage[] = [{ role: "user", content: userText }];
		return {
			body: {
				model: adapter.model ?? agentLlmConfig.model,
				messages,
				max_tokens: agentLlmConfig.anthropicMaxOutputTokens,
				stream: true,
				system: systemPrompt,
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
							...images.map(({ mime, base64 }) => ({
								type: "image",
								source: { type: "base64", media_type: mime, data: base64 },
							})),
							{ type: "text", text: userText },
						],
					},
				],
				max_tokens: agentLlmConfig.anthropicMaxOutputTokens,
				stream: true,
			},
		};
	}
}
