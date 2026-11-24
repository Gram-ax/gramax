export type ChatCompletionToolDefinition = {
	type: "function";
	function: {
		name: string;
		description: string;
		parameters: Record<string, unknown>;
	};
};

export type ChatCompletionToolCall = {
	id: string;
	type: "function";
	function: { name: string; arguments: string };
};

export type ChatCompletionMessage =
	| { role: "system"; content: string }
	| { role: "user"; content: string }
	| {
			role: "assistant";
			content: string | null;
			reasoning_content?: string | null;
			tool_calls?: ChatCompletionToolCall[];
	  }
	| { role: "tool"; tool_call_id: string; content: string };

export type ChatCompletionUsage = {
	prompt_tokens?: number;
	completion_tokens?: number;
	total_tokens?: number;
	prompt_cache_hit_tokens?: number;
	prompt_cache_miss_tokens?: number;
};

export type ChatIterationResult = {
	content: string | null;
	reasoning_content?: string | null;
	tool_calls?: ChatCompletionToolCall[];
	finish_reason: string | null;
};

export type AnthropicCacheControl = { type: "ephemeral" };

export type AnthropicContentBlock =
	| { type: "text"; text: string }
	| { type: "tool_use"; id: string; name: string; input: unknown }
	| { type: "tool_result"; tool_use_id: string; content: string };

export type AnthropicMessage = {
	role: "user" | "assistant";
	content: string | AnthropicContentBlock[];
};

export type AnthropicTool = {
	name: string;
	description: string;
	input_schema: Record<string, unknown>;
};

export type AgentLlmImage = { mime: string; base64: string };

export type AgentLlmRequestBody = { body: Record<string, unknown> };
