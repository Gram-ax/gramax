import type { AgentLlmEndpoint } from "./agentLlmEndpoint";
import type { AiApiProtocol } from "./agentLlmModel";

export class AgentLlmAdapter {
	constructor(readonly endpoint: AgentLlmEndpoint) {}

	get url(): string {
		return this.endpoint.url;
	}

	get credentials(): RequestCredentials {
		return this.endpoint.kind === "enterpriseCloud" ? "include" : "same-origin";
	}

	get model(): string | undefined {
		return this.endpoint.kind === "direct" ? undefined : this.endpoint.model;
	}

	get protocol(): AiApiProtocol {
		return this.endpoint.protocol;
	}

	get reasoningEffort(): string | undefined {
		return this.endpoint.kind === "direct" ? undefined : this.endpoint.reasoningEffort;
	}

	isAuthenticationConfigured(): boolean {
		switch (this.endpoint.kind) {
			case "direct":
				return Boolean(this.endpoint.apiKey) && Boolean(this.endpoint.url);
			case "enterprise":
				return Boolean(this.endpoint.token) && Boolean(this.endpoint.url);
			case "enterpriseCloud":
				return true;
		}
	}

	getHeaders(): Record<string, string> {
		return {
			"Content-Type": "application/json",
			Accept: "text/event-stream",
			...this.getAuthorizationHeaders(),
		};
	}

	getAuthorizationHeaders(): Record<string, string> {
		const token = this._getAuthorizationToken();
		return token ? { Authorization: `Bearer ${token}` } : {};
	}

	private _getAuthorizationToken(): string | undefined {
		switch (this.endpoint.kind) {
			case "direct":
				return this.endpoint.apiKey;
			case "enterprise":
				return this.endpoint.token;
			case "enterpriseCloud":
				return undefined;
		}
	}
}
