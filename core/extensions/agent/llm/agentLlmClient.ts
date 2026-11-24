import type { AgentLlmAdapter } from "./agentLlmAdapter";
import { AgentLlmAdapter as AgentLlmAdapterClass } from "./agentLlmAdapter";
import { AgentLlmChat } from "./agentLlmChat";
import type { AgentLlmEndpoint } from "./agentLlmEndpoint";
import type { AgentLlmMapper } from "./agentLlmMapper";
import { AGENT_LLM_PROTOCOLS } from "./agentLlmProtocols";

export class AgentLlmClient {
	readonly adapter: AgentLlmAdapter;
	readonly mapper: AgentLlmMapper;
	readonly chat: AgentLlmChat;

	private constructor(adapter: AgentLlmAdapter, mapper: AgentLlmMapper, chat: AgentLlmChat) {
		this.adapter = adapter;
		this.mapper = mapper;
		this.chat = chat;
	}

	static create(endpoint: AgentLlmEndpoint): AgentLlmClient {
		const adapter = new AgentLlmAdapterClass(endpoint);
		const protocol = AGENT_LLM_PROTOCOLS[adapter.protocol];
		return new AgentLlmClient(adapter, protocol.createMapper(), new AgentLlmChat(protocol));
	}
}
