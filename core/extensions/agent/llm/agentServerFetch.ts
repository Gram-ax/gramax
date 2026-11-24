import { getExecutingEnvironment } from "@app/resolveModule/env";
import resolveModule from "@app/resolveModule/frontend";
import type { AgentLlmEndpoint } from "./agentLlmEndpoint";

// Tauri reaches GES Cloud through the native client: the webview does not send the Cloud session cookies
export const fetchAgentServer = (endpoint: AgentLlmEndpoint, url: string, init: RequestInit): Promise<Response> =>
	getExecutingEnvironment() === "tauri" && endpoint.kind === "enterpriseCloud"
		? resolveModule("httpFetch")(url, init, { timeout: { type: "off" } })
		: fetch(url, init);
