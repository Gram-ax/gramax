import type { AgentEvent } from "../core/events";
import { getUserMessage } from "../prompts";
import { type AgentLlmMessageBuilder, walkAgentEvents } from "./agentLlmMessageBuilder";

jest.mock("../prompts", () => ({
	getAgentSkills: jest.fn(async (_app, _ctx, _commands, catalogName?: string) => [
		{ itemPath: "@skills/s", catalogName, name: `${catalogName}-skill`, description: "", content: "" },
	]),
	getSystemPrompt: jest.fn(async () => "system"),
	getUserMessage: jest.fn(async () => "user"),
}));

const builder: AgentLlmMessageBuilder<null> = {
	pushSystem: () => {},
	pushUser: () => {},
	pushAssistant: () => {},
	pushToolResult: () => {},
	reset: () => {},
	build: () => null,
};

describe("walkAgentEvents", () => {
	test("offers each message the skills of the catalog it was sent from", async () => {
		const events: AgentEvent[] = [
			{ type: "user_message", turnId: "t1", ts: 1, content: "hi", openCatalogName: "docs" },
			{ type: "catalog_snapshot", turnId: "t1", ts: 1, catalogName: "docs", content: "" },
			{ type: "user_message", turnId: "t2", ts: 2, content: "go", openCatalogName: "api", useSkill: "api-skill" },
		];

		await walkAgentEvents({} as never, {} as never, {} as never, events, "docs", builder);

		const skillNames = (getUserMessage as jest.Mock).mock.calls.map(([, , , skills]) => skills[0].name);
		expect(skillNames).toEqual(["docs-skill", "api-skill"]);
	});
});
