jest.mock("@app/resolveModule/env", () => ({
	...jest.requireActual("@app/resolveModule/env"),
	getExecutingEnvironment: jest.fn(() => "docportal"),
}));

const getExecutingEnvironment: jest.Mock = jest.requireMock("@app/resolveModule/env").getExecutingEnvironment;

import { getSystemPrompt } from ".";
import { AGENT_PROMPT_MAP } from "./agentPromptMap";

const app = {
	agentManager: { secrets: { refs: () => ({ jira: "token" }) } },
	em: { getConfig: () => ({}) },
	wm: { current: () => ({ getCatalog: async () => null }) },
} as never;

describe("read-only system prompt", () => {
	it("uses only the read-only prompt on docportal", async () => {
		getExecutingEnvironment.mockReturnValue("docportal");
		const text = await getSystemPrompt(app, {} as never);

		expect(text).toBe(AGENT_PROMPT_MAP.systemReadOnly);
		expect(text).not.toContain("write_catalog_item");
		expect(text).not.toContain("git_");
		expect(text).not.toContain("@skills/");
	});

	it("ignores the catalog prompt override on docportal", async () => {
		getExecutingEnvironment.mockReturnValue("docportal");
		const catalog = { customProviders: { agentResourcesProvider: { getSystemPrompt: async () => "OVERRIDE" } } };
		const appWithOverride = { ...(app as object), wm: { current: () => ({ getCatalog: async () => catalog }) } };
		const text = await getSystemPrompt(appWithOverride as never, {} as never, "docs");

		expect(text).toBe(AGENT_PROMPT_MAP.systemReadOnly);
	});

	it("keeps the editing prompt and secrets outside docportal", async () => {
		getExecutingEnvironment.mockReturnValue("tauri");
		const text = await getSystemPrompt(app, {} as never);

		expect(text.startsWith(AGENT_PROMPT_MAP.system)).toBe(true);
		expect(text).not.toContain(AGENT_PROMPT_MAP.systemReadOnly);
		expect(text).toContain(AGENT_PROMPT_MAP.secretsPreamble);
	});
});
