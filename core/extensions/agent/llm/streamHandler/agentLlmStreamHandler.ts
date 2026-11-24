import type { ChatCompletionUsage, ChatIterationResult } from "../agentLlmContracts";

export interface AgentStreamHandler {
	collectStreamResult(
		body: ReadableStream<Uint8Array>,
		onContentDelta: (piece: string) => void,
		options?: { signal?: AbortSignal; onUsage?: (usage: ChatCompletionUsage) => void },
	): Promise<ChatIterationResult>;
}
