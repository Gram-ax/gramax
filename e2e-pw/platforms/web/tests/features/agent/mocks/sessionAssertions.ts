import type { AgentEvent } from "@ext/agent/core/events";
import type { Page } from "@playwright/test";

type ToolResult = Extract<AgentEvent, { type: "tool_result" }>;

const isToolResult = (event: AgentEvent): event is ToolResult => event.type === "tool_result";

function getLatestSession(page: Page) {
	return page.evaluate(async () => {
		const commands = await window.debug.commands();
		const { sessions } = await commands.agent.session.list.do({});
		const idle = sessions.filter((s) => !s.processing);
		return idle.at(-1) ?? sessions.at(-1) ?? null;
	});
}

export async function getSuccessfulToolNames(page: Page): Promise<string[]> {
	const session = await getLatestSession(page);
	if (!session) return [];
	return session.events
		.filter(isToolResult)
		.filter((e) => !e.isError)
		.map((e) => e.name);
}

export async function getToolResultContent(page: Page, toolName: string): Promise<string | null> {
	const session = await getLatestSession(page);
	const result = session?.events.findLast((e) => e.type === "tool_result" && e.name === toolName);
	return result && "content" in result ? (result.content ?? null) : null;
}

export async function getInvokedToolNames(page: Page): Promise<string[]> {
	const session = await getLatestSession(page);
	if (!session) return [];
	const names = new Set<string>();
	for (const event of session.events) {
		if (event.type === "tool_call_requested" || event.type === "tool_result") {
			names.add(event.name);
		}
	}
	return [...names];
}

export async function getFailedToolErrors(page: Page): Promise<string[]> {
	const session = await getLatestSession(page);
	if (!session) return [];
	return session.events
		.filter(isToolResult)
		.filter((e) => e.isError)
		.map((e) => `${e.name}: ${e.contentPreview}`);
}
