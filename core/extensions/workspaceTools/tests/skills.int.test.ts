import type { CommandTree } from "@app/commands";
import getTree from "@app/commands/workspaceTools/getTree";
import TestContext from "@app/test/TestContext";
import { getSkill, getWorkspaceSkills } from "@ext/agent/core/agentSkills";
import { runReadCatalogItem } from "@ext/agent/mcp/tools/readCatalogItem";
import { readPermission } from "@ext/security/logic/Permission/Permissions";
import User from "@ext/security/logic/User/User";
import { listTools } from "../logic/serverApi";
import ToolsFixture, { md, SKELETON, TOOLS_NAME } from "./toolsFixture";

jest.mock("@ext/agent/core/agentMode", () => ({ getAgentMode: jest.fn(() => "full") }));
const { getAgentMode } = jest.requireMock("@ext/agent/core/agentMode");

const STYLE = md("Company style", "Use when writing docs.\n\nAddress the reader formally.", "order: 1\n");

const PUBLISHED = {
	...SKELETON,
	"skills/_index.md": md("Skills", "", "order: 3\n"),
	"skills/style.md": STYLE,
	"skills/releases/_index.md": md("Releases", "A section, not a skill.", "order: 2\n"),
	"skills/releases/note.md": md(
		"Release note",
		"Use for release notes.\n\nList the changes. Sign with the [requisites](./../../fragments/req.md).",
		"order: 1\n",
	),
	"skills/releases/style.md": md("Release style", "Use for release texts.\n\nShort sentences.", "order: 2\n"),
	"skills/draft.md": md("Draft", "", "order: 3\n"),
	"fragments/req.md": md("Requisites", "Requisites text"),
};

const DOCS = {
	"docs/.doc-root.yaml": "title: Docs\nsyntax: xml\n",
	"docs/a.md": md("A", "Text"),
};

class PortalUser extends User {
	override get type() {
		return "enterprise" as const;
	}
}

const signedIn = (...readable: string[]) => {
	const user = new PortalUser(true);
	for (const catalogName of readable) user.addCatalogPermission(catalogName, readPermission);
	return new TestContext({ user });
};

const commands = {} as CommandTree;

let fixture: ToolsFixture;
let ctx: TestContext;

const listed = async (user = ctx.user) =>
	Promise.all(
		(await listTools(fixture.current, user, "skill")).map(async ({ id, article, owner }) => ({
			id,
			title: article.getTitle(),
			text: await article.getContent(),
			published: owner.name !== TOOLS_NAME,
		})),
	);

const agentSkills = () => getWorkspaceSkills(fixture.app, ctx, commands);

const agentSkill = (itemPath: string) => getSkill(fixture.app, ctx, commands, "@workspace", itemPath);

describe("The workspace skills read from the tools repository", () => {
	beforeAll(async () => {
		fixture = new ToolsFixture(PUBLISHED, DOCS);
		const app = await fixture.start(undefined, {}, "editor");
		ctx = new TestContext();
		Reflect.set(getTree, "_app", app);
	});

	afterEach(async () => {
		getAgentMode.mockReturnValue("full");
		await fixture.discardLocalChanges();
	});

	afterAll(async () => {
		await fixture.dispose();
	});

	test("are the articles with content of the Skills group in origin/master; a section and an empty article are not", async () => {
		expect(await listed()).toEqual([
			{ id: "style", title: "Company style", text: expect.stringContaining("formally"), published: true },
			{ id: "note", title: "Release note", text: expect.stringContaining("List the changes"), published: true },
			{ id: "style", title: "Release style", text: expect.stringContaining("Short sentences"), published: true },
		]);
	});

	test("show in the tree of the group, where a section folds and an empty article cannot be picked", async () => {
		const tree = await getTree.do({ ctx, type: "skill" });

		expect(tree.map(({ title, selectable, children }) => [title, selectable, children.length])).toEqual([
			["Company style", true, 0],
			["Releases", false, 2],
			["Draft", false, 0],
		]);
	});

	test("show this user an unpublished change of a skill at once, from the working tree", async () => {
		await fixture.edit({
			"skills/style.md": md("Company style", "Use for everything.\n\nBe brief.", "order: 1\n"),
		});

		const [style, note] = await listed();
		expect(style).toEqual({
			id: "style",
			title: "Company style",
			text: expect.stringContaining("Be brief"),
			published: false,
		});
		expect(note.published).toBe(true);
	});

	test("show a skill this user added before it is published, and drop one deleted locally", async () => {
		await fixture.edit({ "skills/tone.md": md("Tone", "Use for tone.\n\nStay calm."), "skills/style.md": null });

		expect((await listed()).map(({ title }) => title).sort()).toEqual(["Release note", "Release style", "Tone"]);
	});

	test("take a published change after a fetch, without a pull", async () => {
		fixture.commit(
			{ "skills/style.md": md("Company style", "Use when asked.\n\nPublished anew.", "order: 1\n") },
			"style",
		);
		await fixture.fetch();
		const repo = fixture.current.getAllCatalogs().get(TOOLS_NAME).repo;
		await repo.events.emit("fetch", { repo, force: false, remoteHeadChanged: true });
		await fixture.settle();

		expect((await listed())[0].text).toContain("Published anew");

		fixture.commit({ "skills/style.md": STYLE }, "style back");
		await fixture.fetch();
	});

	test("are not listed to a user who cannot read the tools catalog", async () => {
		expect(await listed(signedIn("docs").user)).toEqual([]);
		expect((await listed(signedIn("docs", TOOLS_NAME).user)).map(({ id }) => id)).toEqual([
			"style",
			"note",
			"style",
		]);
	});

	describe("reach the agent", () => {
		test("as skills of @workspace: the title names it, the first paragraph describes it", async () => {
			expect(await agentSkills()).toEqual([
				{
					name: "Company style",
					catalogName: "@workspace",
					itemPath: "@skills/Company style",
					description: "Use when writing docs.",
					content: expect.stringContaining("Address the reader formally."),
					id: "style",
				},
				expect.objectContaining({ name: "Release note", itemPath: "@skills/Release note" }),
				expect.objectContaining({
					name: "Release style",
					content: expect.stringContaining("Short sentences."),
				}),
			]);
		});

		test("by the address @workspace + @skills/<title>, and by the file name", async () => {
			const note = await agentSkill("@skills/Release note");
			expect(note.content).toContain("List the changes.");
			expect(note.content).toMatch(/\[requisites\]\(\S*fragments\/req\)/);
			expect((await agentSkill("@skills/note")).name).toBe("Release note");
			expect((await agentSkill("@skills/Release style")).content).toContain("Short sentences.");
			expect(await agentSkill("@skills/Draft")).toBeNull();
			expect(await agentSkill("@skills/Missing")).toBeNull();
		});

		test("through read_catalog_item, with this user's unpublished change", async () => {
			await fixture.edit({
				"skills/style.md": md("Company style", "Use for everything.\n\nBe brief.", "order: 1\n"),
			});

			const result = await runReadCatalogItem({
				app: fixture.app,
				ctx,
				commands,
				tools: [],
				input: { catalogName: "@workspace", itemPath: "@skills/Company style" },
			});

			expect(result).toMatchObject({
				ok: true,
				data: {
					catalogName: "@workspace",
					title: "Company style",
					content: expect.stringContaining("Be brief."),
				},
			});
		});

		test("never on a portal, where the agent only reads published catalogs", async () => {
			getAgentMode.mockReturnValue("readOnly");

			expect(await agentSkills()).toEqual([]);
			expect(await agentSkill("@skills/Company style")).toBeNull();
		});
	});
});

describe("A tools repository made before the Skills group", () => {
	beforeAll(async () => {
		fixture = new ToolsFixture({ ...SKELETON, "fragments/req.md": md("Requisites", "Requisites text") }, DOCS);
		await fixture.start(undefined, {}, "editor");
		ctx = new TestContext();
	});

	afterAll(async () => {
		await fixture.dispose();
	});

	test("has no workspace skills and fails nothing", async () => {
		expect(await listed()).toEqual([]);
		expect(await agentSkills()).toEqual([]);
		expect(await agentSkill("@skills/Company style")).toBeNull();
	});
});

describe("A workspace without tools, as outside GES", () => {
	beforeAll(async () => {
		fixture = new ToolsFixture(PUBLISHED, DOCS);
		await fixture.start(null);
		ctx = new TestContext();
	});

	afterAll(async () => {
		await fixture.dispose();
	});

	test("has no workspace skills", async () => {
		expect(await listed()).toEqual([]);
		expect(await agentSkills()).toEqual([]);
	});
});
