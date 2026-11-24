jest.mock("../../core/agentSkills", () => ({ getSkill: jest.fn() }));

import { getSkill } from "../../core/agentSkills";
import { runGetCatalogItemHeadings } from "./getCatalogItemHeadings";

const headingsAt = async (depth?: number) => {
	const result = await runGetCatalogItemHeadings({
		app: {},
		ctx: {},
		commands: {},
		input: { catalogName: "docs", itemPath: "skill.md", depth },
	} as never);
	return (result.data as { headings: string }).headings.split("\n");
};

describe("runGetCatalogItemHeadings", () => {
	beforeEach(() => {
		(getSkill as jest.Mock).mockResolvedValue({
			name: "Skill",
			content: "# Hello\n\n## Nested heading\n\nOriginal body",
		});
	});

	test("indents nested headings and gives each its anchor", async () => {
		expect(await headingsAt()).toEqual(['"Hello" [hello]', '  "Nested heading" [nested-heading]']);
	});

	test("cuts the headings at the requested depth and marks the hidden ones", async () => {
		expect(await headingsAt(1)).toEqual(['"Hello" [hello] …']);
	});
});
