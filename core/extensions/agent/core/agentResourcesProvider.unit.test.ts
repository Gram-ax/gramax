import type { AgentMode } from "./agentMode";
import AgentResourcesProvider from "./agentResourcesProvider";

let mockMode: AgentMode = "full";
jest.mock("./agentMode", () => ({ getAgentMode: () => mockMode }));

describe("AgentResourcesProvider.notFoundMessage", () => {
	afterEach(() => {
		mockMode = "full";
	});

	test("points a system skill read from a catalog to @system", () => {
		expect(AgentResourcesProvider.notFoundMessage("docs", "@skills/planning")).toBe(
			'Item not found: @skills/planning is a system skill, read it with catalogName "@system"',
		);
	});

	test("an unknown skill or article is not found under the path it was given", () => {
		expect(AgentResourcesProvider.notFoundMessage("docs", "@skills/unknown")).toBe(
			"Item not found: @skills/unknown",
		);
		expect(AgentResourcesProvider.notFoundMessage("docs", "guides/setup")).toBe("Item not found: guides/setup");
	});

	test("in read-only mode a system skill is just not found, since skills cannot be read there", () => {
		mockMode = "readOnly";
		expect(AgentResourcesProvider.notFoundMessage("docs", "@skills/planning")).toBe(
			"Item not found: @skills/planning",
		);
	});
});
