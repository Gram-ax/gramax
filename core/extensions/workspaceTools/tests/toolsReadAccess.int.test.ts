import getProperties from "@app/commands/templates/getProperties";
import ensure from "@app/commands/workspaceTools/ensure";
import getLink from "@app/commands/workspaceTools/getLink";
import getState from "@app/commands/workspaceTools/getState";
import getTree from "@app/commands/workspaceTools/getTree";
import TestContext from "@app/test/TestContext";
import { readPermission } from "@ext/security/logic/Permission/Permissions";
import User from "@ext/security/logic/User/User";
import ToolsFixture, { md, SKELETON, TOOLS_NAME } from "./toolsFixture";

const PUBLISHED = {
	...SKELETON,
	"fragments/req.md": md("Requisites", "Requisites text"),
	"templates/howto.md": md(
		"How-to",
		"How-to text",
		"customProperties:\n  - name: status\n    type: Enum\n    values: [draft]\n",
	),
};

const DOCS = {
	"docs/.doc-root.yaml": "title: Docs\nsyntax: xml\n",
	"docs/a.md": md("A", '<fragment id="req" type="workspace"/>'),
};

/** A signed-in user of a portal: the security rules let a base user read everything. */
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

let fixture: ToolsFixture;

describe("The workspace tools asked about on a portal", () => {
	beforeAll(async () => {
		fixture = new ToolsFixture(PUBLISHED, DOCS);
		const app = await fixture.start();
		for (const command of [ensure, getTree, getLink, getState, getProperties]) Reflect.set(command, "_app", app);
	});

	afterAll(async () => {
		await fixture.dispose();
	});

	describe("tell a signed-in user who cannot read the tools catalog nothing", () => {
		const guest = () => signedIn("docs");

		test("of the tools in a picker", async () => {
			expect(await getTree.do({ ctx: guest(), type: "fragment" })).toEqual([]);
			expect(await getTree.do({ ctx: guest(), type: "template" })).toEqual([]);
		});

		test("of where a tool lies", async () => {
			expect(await getLink.do({ ctx: guest(), type: "fragment", id: "req" })).toBeNull();
		});

		test("of the tools catalog, its links, changes and errors", async () => {
			expect(await getState.do({ ctx: guest() })).toEqual({ enabled: false });
		});

		test("of the same state when asked to make sure the tools are there", async () => {
			expect(await ensure.do({ ctx: guest() })).toEqual({ enabled: false });
		});

		test("of a workspace template's properties", async () => {
			expect(await getProperties.do({ ctx: guest(), catalogName: "docs", id: "howto" })).toEqual([]);
		});
	});

	test("answer a reader of the tools catalog in full", async () => {
		const ctx = signedIn("docs", TOOLS_NAME);

		expect((await getTree.do({ ctx, type: "fragment" })).map((node) => node.title)).toEqual(["Requisites"]);
		expect(await getLink.do({ ctx, type: "fragment", id: "req" })).toEqual({ pathname: expect.any(String) });
		expect(await getState.do({ ctx })).toMatchObject({ enabled: true, catalogName: TOOLS_NAME, status: "ready" });
		expect(await ensure.do({ ctx })).toMatchObject({ enabled: true, catalogName: TOOLS_NAME });
		expect(await getProperties.do({ ctx, catalogName: "docs", id: "howto" })).toEqual([
			{ name: "status", type: "Enum", values: ["draft"] },
		]);
	});
});
