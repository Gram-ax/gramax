import type { CommandTree } from "@app/commands";
import type Application from "@app/types/Application";
import type Context from "@core/Context/Context";
import { getSkill, getWorkspaceSkills } from "./agentSkills";

const mockListTools = jest.fn();

jest.mock("@ext/workspaceTools", () => ({
	workspaceToolsServer: { listTools: (...args: unknown[]) => mockListTools(...args) },
}));
jest.mock("./agentMode", () => ({ getAgentMode: () => "full" }));

const app = {
	wm: { current: () => ({}) },
	// A skill outside a chat has no session, so no file numbers to carry.
	agentManager: { sessions: { fileHandles: () => undefined } },
} as unknown as Application;
const ctx = { user: {} } as Context;
const commands = {} as CommandTree;

const tool = (id: string, title: string, body: string) => ({
	id,
	owner: { ctx: () => ({ name: "workspace-tools" }) },
	article: {
		props: { title },
		getTitle: () => title,
		getContent: async () => body,
		ref: { path: { value: `skills/${id}.md` } },
	},
});

const STYLE = tool("style", "Style", "Use for style.\n\nBe brief.");
// The agent's view of an article refuses a diagram without a file.
const BROKEN = tool("broken", "Broken", 'Use never.\n\n<mermaid width="100" />');
const NOTE = tool("note", "Note", "Use for notes.\n\nList the changes.");

beforeEach(() => mockListTools.mockReset());

describe("the workspace skills gathered for a chat", () => {
	test("leave out a skill whose text cannot be read, and keep the rest", async () => {
		mockListTools.mockResolvedValue([STYLE, BROKEN, NOTE]);

		expect((await getWorkspaceSkills(app, ctx, commands)).map(({ name }) => name)).toEqual(["Style", "Note"]);
	});

	test("are none when the tools cannot be listed, so the chat still answers", async () => {
		mockListTools.mockRejectedValue(new Error("the tools repository is broken"));

		expect(await getWorkspaceSkills(app, ctx, commands)).toEqual([]);
	});

	test("carry the file name of their article, which a rename of the skill does not change", async () => {
		mockListTools.mockResolvedValue([STYLE]);

		expect(await getWorkspaceSkills(app, ctx, commands)).toEqual([
			expect.objectContaining({ id: "style", name: "Style", catalogName: "@workspace" }),
		]);
	});
});

describe("a workspace skill read by its address", () => {
	test("is found by its title before another skill's file name", async () => {
		mockListTools.mockResolvedValue([tool("Note", "Titled otherwise", "Use rarely.\n\nFirst."), NOTE]);

		expect((await getSkill(app, ctx, commands, "@workspace", "@skills/Note")).content).toContain(
			"List the changes.",
		);
	});

	test("is found by its file name when no skill has that title", async () => {
		mockListTools.mockResolvedValue([STYLE, NOTE]);

		expect((await getSkill(app, ctx, commands, "@workspace", "@skills/note")).name).toBe("Note");
	});
});
