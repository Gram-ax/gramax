import type { Page, Route } from "@playwright/test";
import { buildSseBody, buildSseStop, buildSseToolCall } from "./sse";

export type PlannedCall = { name: string; args: Record<string, unknown> };

// "/ai-agent/chat" is our own proxy route; "chat/completions" is the direct/workspace-AI path,
// which still talks to a raw OpenAI-compatible endpoint.
const LLM_ROUTE_PATTERNS = ["**/ai-agent/chat", "**/*chat/completions**"];

export async function installAgentLlmRouteMock(page: Page, plannedCalls: PlannedCall[]) {
	let iteration = 0;

	const handler = async (route: Route) => {
		const body = route.request().postDataJSON() as { tools?: unknown[] } | null;
		if (!body?.tools?.length) {
			await route.fulfill({
				status: 200,
				contentType: "text/event-stream",
				body: buildSseBody([buildSseStop("E2E auto title")]),
			});
			return;
		}

		const next = plannedCalls[iteration];
		if (next) {
			iteration += 1;
			await route.fulfill({
				status: 200,
				contentType: "text/event-stream",
				body: buildSseBody([buildSseToolCall(next.name, next.args, `e2e-call-${iteration}`)]),
			});
			return;
		}

		await route.fulfill({
			status: 200,
			contentType: "text/event-stream",
			body: buildSseBody([buildSseStop("E2E mock scenario complete.")]),
		});
	};

	for (const pattern of LLM_ROUTE_PATTERNS) await page.route(pattern, handler);
}

export async function uninstallAgentLlmRouteMock(page: Page) {
	for (const pattern of LLM_ROUTE_PATTERNS) await page.unroute(pattern);
}
