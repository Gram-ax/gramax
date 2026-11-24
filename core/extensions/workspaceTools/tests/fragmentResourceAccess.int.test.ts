import { type CommandTree, createCommands } from "@app/commands";
import get from "@app/commands/article/resource/get";
import { callAsPortal, PortalUser } from "@app/test/serverAccess";
import TestContext from "@app/test/TestContext";
import ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import { readPermission } from "@ext/security/logic/Permission/Permissions";
import User from "@ext/security/logic/User/User";
import ToolsFixture, { md, SKELETON, TOOLS_NAME } from "./toolsFixture";

const PUBLISHED = {
	...SKELETON,
	"fragments/pic.md": md("Pic", "Before the image\n\n![](./pic.png)\n\n[The form](./form.pdf)"),
	"fragments/pic.png": "fragment image",
	"fragments/form.pdf": "fragment file",
	"fragments/internal.png": "a file no fragment shows",
};

const DOCS = {
	"docs/.doc-root.yaml": "title: Docs\nsyntax: xml\n",
	"docs/host.md": md("Host", '<fragment id="pic" type="workspace" branch="master"/>'),
	"docs/other.md": md("Other", "Shows no fragment"),
};

/** An anonymous visitor or a guest of a portal: reads the public catalog, is in no group that reads the tools. */
class Visitor extends User {
	override get type() {
		return "enterprise" as const;
	}
}

const visitor = () => {
	const user = new Visitor();
	user.addCatalogPermission("docs", readPermission);
	return new TestContext({ user });
};

/**
 * Asks the way the page of `hostArticle` asks for a file of the workspace fragment it shows. `nested`: the way a
 * fragment inside another one asks — it names the tools catalog as its own, and no scope.
 */
const query = (src: string, hostArticle?: string, nested = false) => {
	const url = new ApiUrlCreator("/", "docs", hostArticle).getArticleResource(
		src,
		undefined,
		nested ? TOOLS_NAME : "docs",
		"pic",
		"fragment",
		nested ? undefined : "workspace",
	);
	return Object.fromEntries(new URL(url.toString(), "http://portal.test").searchParams);
};

const load = async (ctx: TestContext, src: string, hostArticle?: string, nested = false) => {
	const result = await get.do(get.params(ctx, query(src, hostArticle, nested), undefined));
	return result?.hashItem ? (await result.hashItem.getContentAsBinary()).toString() : null;
};

let fixture: ToolsFixture;
let commands: CommandTree;

describe("Files of a workspace fragment, asked for by a reader of the article that shows it", () => {
	beforeAll(async () => {
		fixture = new ToolsFixture(PUBLISHED, DOCS);
		commands = createCommands(await fixture.start());
	});

	afterAll(async () => {
		await fixture.dispose();
	});

	test("load for a visitor who cannot read the tools catalog: its image and its file", async () => {
		expect(await load(visitor(), "./pic.png", "docs/host.md")).toBe("fragment image");
		expect(await load(visitor(), "./form.pdf", "docs/host.md")).toBe("fragment file");
	});

	test("do not load for that visitor from an article that does not show the fragment", async () => {
		expect(await load(visitor(), "./pic.png", "docs/other.md")).toBeNull();
		expect(await load(visitor(), "./pic.png")).toBeNull();
	});

	test("do not load for that visitor a file the fragment does not show, inside the tools or outside", async () => {
		expect(await load(visitor(), "./internal.png", "docs/host.md")).toBeNull();
		expect(await load(visitor(), "../.doc-root.yaml", "docs/host.md")).toBeNull();
		expect(await load(visitor(), "../../../docs/other.md", "docs/host.md")).toBeNull();
	});

	test("do not load for that visitor by naming the tools catalog, which is no right to read it", async () => {
		expect(await load(visitor(), "./pic.png", undefined, true)).toBeNull();
		expect(await load(visitor(), "./internal.png", "docs/host.md", true)).toBeNull();
		expect(await load(visitor(), "./pic.png", "docs/host.md", true)).toBe("fragment image");
	});

	test("do not load for someone who cannot read the article that shows the fragment", async () => {
		expect(await load(new TestContext({ user: new Visitor() }), "./pic.png", "docs/host.md")).toBeNull();
	});

	test("load for a user who reads the tools catalog the files the fragment shows, and no other", async () => {
		const reader = new TestContext();

		expect(await load(reader, "./pic.png")).toBe("fragment image");
		expect(await load(reader, "./internal.png")).toBeNull();
	});

	describe("asked over the portal API, by a fragment nested in another one", () => {
		const signedInGuest = () => new PortalUser({ catalogs: { docs: ["ReadCatalogContent"] } });

		const ask = async (user: PortalUser, request: Record<string, string>) => {
			const { status, result } = await callAsPortal(fixture.app, commands, get, user, request);
			const content = result?.hashItem ? (await result.hashItem.getContentAsBinary()).toString() : null;
			return { status, content };
		};

		test("load for a guest who reads the article that shows the fragment", async () => {
			expect(await ask(signedInGuest(), query("./pic.png", "docs/host.md", true))).toEqual({
				status: 200,
				content: "fragment image",
			});
		});

		test("are refused to a guest who cannot read that article", async () => {
			expect((await ask(new PortalUser({}), query("./pic.png", "docs/host.md", true))).status).toBe(403);
		});

		test("are refused when the named article does not show the fragment, or does not exist", async () => {
			expect((await ask(signedInGuest(), query("./pic.png", "docs/other.md", true))).status).toBe(403);
			expect((await ask(signedInGuest(), query("./pic.png", "docs/none.md", true))).status).toBe(403);
		});

		test("are refused without an article that shows the fragment", async () => {
			expect((await ask(signedInGuest(), query("./pic.png", undefined, true))).status).toBe(403);
		});

		test("are refused when the request is not for a fragment's file", async () => {
			const { providerType: _, ...notAFragment } = query("./pic.png", "docs/host.md", true);

			expect((await ask(signedInGuest(), notAFragment)).status).toBe(403);
		});
	});
});
