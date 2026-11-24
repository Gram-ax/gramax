import type { ChatCompletionToolCall } from "../agentLlmContracts";

export type ToolCallAccumulatorEntry = { id: string; name: string; arguments: string };
export type ToolCallAccumulator = Map<number, ToolCallAccumulatorEntry>;

export const toolCallAccsToCalls = (accs: ToolCallAccumulator): ChatCompletionToolCall[] => {
	const indices = [...accs.keys()].sort((a, b) => a - b);
	return indices.map((index) => {
		const call = accs.get(index)!;
		return {
			id: call.id,
			type: "function" as const,
			function: { name: call.name, arguments: call.arguments },
		};
	});
};
