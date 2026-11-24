import getDiffTree from "@app/commands/versionControl/diff/getDiffTree";
import TestContext from "@app/test/TestContext";
import ToolsFixture, { git, md, SKELETON, TOOLS_NAME, writeFiles } from "./toolsFixture";

const DOCS = { "docs/.doc-root.yaml": "title: Docs\n", "docs/a.md": md("A", "Text") };

let fixture: ToolsFixture;

const publishList = async (catalogName: string) => {
	const tree = await getDiffTree.do({ ctx: new TestContext(), catalogName, oldScope: "HEAD" });
	return { names: tree.data.flatMap((item) => ("name" in item ? [item.name] : [])), overview: tree.overview };
};

describe("Publish panel of the tools catalog", () => {
	beforeAll(async () => {
		fixture = new ToolsFixture(SKELETON, DOCS);
		const app = await fixture.start(undefined, {}, "editor");
		Reflect.set(getDiffTree, "_app", app);
	});

	afterEach(async () => {
		await fixture.discardLocalChanges();
	});

	afterAll(async () => {
		await fixture.dispose();
	});

	test("lists a new tool", async () => {
		await fixture.edit({ "fragments/hi.md": md("Hi", "Hello") }, TOOLS_NAME);

		const { names, overview } = await publishList(TOOLS_NAME);

		expect(overview).toMatchObject({ added: 1 });
		expect(names).toContain("Hi");
	});

	test("lists a new template", async () => {
		await fixture.edit({ "templates/fresh.md": md("Fresh template", "Template text") }, TOOLS_NAME);

		const { names } = await publishList(TOOLS_NAME);

		expect(names).toContain("Fresh template");
	});

	test("lists a changed tool and a deleted one", async () => {
		writeFiles(fixture.tools, { "fragments/kept.md": md("Kept", "v1"), "fragments/gone.md": md("Gone", "v1") });
		git(fixture.tools, "add -A");
		git(fixture.tools, 'commit -q -m "tools"');
		await fixture.notify([{ relPath: "", kind: { type: "rescan" } }], TOOLS_NAME);
		await fixture.edit({ "fragments/kept.md": md("Kept", "v2"), "fragments/gone.md": null }, TOOLS_NAME);

		const { names } = await publishList(TOOLS_NAME);

		expect(names).toEqual(expect.arrayContaining(["Kept", "Gone"]));
	});
});
