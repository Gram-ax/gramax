import * as agentSkills from "../core/agentSkills";
import { getAgentSkills, getAgentSkillsDescriptions, getForcedSkillDescription, getUserMessage } from ".";
import type { AgentSkill } from "./skills/skill";
import { SKILL_PROMPT_MAP } from "./skills/skillPromptMap";

jest.mock("../core/agentMode", () => ({ getAgentMode: () => "full" }));

const skill = (catalogName: string, name: string, text: string): AgentSkill => ({
	name,
	catalogName,
	itemPath: `@skills/${name}`,
	description: `${text} description`,
	content: `${text} content`,
});

const WORKSPACE_STYLE = skill("@workspace", "Style", "workspace style");
const WORKSPACE_NOTE = skill("@workspace", "Release note", "workspace note");
const CATALOG_NOTE = skill("docs", "Release note", "catalog note");

const appWith = (catalogSkills: AgentSkill[] | null) =>
	({
		wm: {
			current: () => ({
				getCatalog: async () =>
					catalogSkills && {
						customProviders: { agentResourcesProvider: { getSkills: async () => catalogSkills } },
					},
			}),
		},
	}) as never;

const offerWorkspaceSkills = (skills: AgentSkill[]) =>
	jest.spyOn(agentSkills, "getWorkspaceSkills").mockResolvedValue(skills);

afterEach(() => jest.restoreAllMocks());

describe("the skills an agent is told about", () => {
	test("come in three sections: built-in, the workspace's, the catalog's", () => {
		const text = getAgentSkillsDescriptions("docs", [WORKSPACE_STYLE, WORKSPACE_NOTE, CATALOG_NOTE]);

		const system = text.indexOf(SKILL_PROMPT_MAP.systemSkillsPreamble);
		const workspace = text.indexOf(SKILL_PROMPT_MAP.workspaceSkillsPreamble);
		const catalog = text.indexOf(SKILL_PROMPT_MAP.catalogSkillsPreamble);
		expect(system).toBeGreaterThan(-1);
		expect(workspace).toBeGreaterThan(system);
		expect(catalog).toBeGreaterThan(workspace);
		expect(text).toContain('catalogName: "@workspace".');
		// The system prompt says a catalogName is a real catalog and names @system as the only alias.
		expect(text.slice(workspace, catalog)).toContain('второй алиас только для чтения, как "@system"');
		// Chat opens a skill link by its address: the workspace's one points to the shared materials.
		expect(text.slice(workspace, catalog)).toContain("[название](@workspace/@skills/<название>)");
		expect(text.slice(workspace, catalog)).toContain("- @workspace/@skills/Style: workspace style description");
		expect(text.slice(catalog)).not.toContain("workspace style description");
	});

	test("name a workspace skill and a catalog skill of one title both, each in its section", () => {
		const text = getAgentSkillsDescriptions("docs", [WORKSPACE_NOTE, CATALOG_NOTE]);
		const catalog = text.indexOf(SKILL_PROMPT_MAP.catalogSkillsPreamble);

		expect(text.slice(0, catalog)).toContain("- @workspace/@skills/Release note: workspace note description");
		expect(text.slice(catalog)).toContain("- docs/@skills/Release note: catalog note description");
	});

	test("have no workspace section while the workspace has no skills", () => {
		const text = getAgentSkillsDescriptions("docs", [CATALOG_NOTE]);

		expect(text).not.toContain(SKILL_PROMPT_MAP.workspaceSkillsPreamble);
		expect(text).toContain(SKILL_PROMPT_MAP.catalogSkillsPreamble);
	});

	test("have no catalog section when only the workspace has skills", () => {
		const text = getAgentSkillsDescriptions("docs", [WORKSPACE_STYLE]);

		expect(text).toContain(SKILL_PROMPT_MAP.workspaceSkillsPreamble);
		expect(text).not.toContain(SKILL_PROMPT_MAP.catalogSkillsPreamble);
	});
});

describe("the skills gathered for a chat in a catalog", () => {
	test("are the workspace's, then the catalog's", async () => {
		offerWorkspaceSkills([WORKSPACE_STYLE]);

		expect(await getAgentSkills(appWith([CATALOG_NOTE]), {} as never, {} as never, "docs")).toEqual([
			WORKSPACE_STYLE,
			CATALOG_NOTE,
		]);
	});

	test("are the workspace's alone on the home page, where no catalog is open", async () => {
		offerWorkspaceSkills([WORKSPACE_STYLE]);

		expect(await getAgentSkills(appWith([CATALOG_NOTE]), {} as never, {} as never)).toEqual([WORKSPACE_STYLE]);
	});

	test("are the workspace's alone when the catalog cannot be opened", async () => {
		offerWorkspaceSkills([WORKSPACE_STYLE]);

		expect(await getAgentSkills(appWith(null), {} as never, {} as never, "docs")).toEqual([WORKSPACE_STYLE]);
	});
});

describe("a skill attached to the message by hand", () => {
	const workspaceNote = { ...WORKSPACE_NOTE, id: "note" };
	const skills = [workspaceNote, CATALOG_NOTE];

	test("is the workspace's when the message names its article", () => {
		const text = getForcedSkillDescription("docs", "Release note", skills, "note");

		expect(text).toContain(SKILL_PROMPT_MAP.forcedSkillPreamble);
		expect(text).toContain("workspace note content");
		expect(text).not.toContain("catalog note content");
	});

	test("is the open catalog's when no article is named, as before workspace skills", () => {
		const text = getForcedSkillDescription("docs", "Release note", skills);

		expect(text).toContain("catalog note content");
		expect(text).not.toContain("workspace note content");
	});

	test("is found by its article after the skill was renamed", () => {
		const renamed = { ...workspaceNote, name: "Release notes", itemPath: "@skills/Release notes" };

		const text = getForcedSkillDescription("docs", "Release note", [renamed, CATALOG_NOTE], "note");

		expect(text).toContain("- @skills/Release notes: workspace note description");
		expect(text).toContain("workspace note content");
	});

	test("is the one picked among workspace skills of one title", () => {
		const first = { ...workspaceNote, id: "first", content: "first content" };
		const second = { ...workspaceNote, id: "second", content: "second content" };

		const text = getForcedSkillDescription("docs", "Release note", [first, second], "second");

		expect(text).toContain("second content");
		expect(text).not.toContain("first content");
	});

	test("is the one picked among workspace skills kept in files of one name", () => {
		const company = { ...WORKSPACE_STYLE, id: "style", name: "Company style", content: "company content" };
		const release = { ...WORKSPACE_STYLE, id: "style", name: "Release style", content: "release content" };

		const text = getForcedSkillDescription("docs", "Release style", [company, release], "style");

		expect(text).toContain("release content");
		expect(text).not.toContain("company content");
	});

	test("is the workspace's on the home page, where no catalog is open", () => {
		const text = getForcedSkillDescription(undefined, "Release note", [workspaceNote], "note");

		expect(text).toContain("workspace note content");
	});

	test("is not taken from the catalog when the workspace has no such skill", () => {
		expect(getForcedSkillDescription("docs", "Release note", [CATALOG_NOTE], "note")).toBe("");
	});

	test("goes to the model whole, with the message", async () => {
		const text = await getUserMessage(
			appWith([]),
			{} as never,
			{
				type: "user_message",
				turnId: "turn-1",
				ts: 1,
				content: "rewrite the intro",
				useSkill: "Release note",
				useSkillWorkspaceId: "note",
				openCatalogName: "docs",
			},
			skills,
		);

		expect(text).toContain("workspace note content");
		expect(text).not.toContain("catalog note content");
		expect(text.endsWith("rewrite the intro")).toBe(true);
	});
});
