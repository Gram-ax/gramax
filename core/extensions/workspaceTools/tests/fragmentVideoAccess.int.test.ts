import getUrl from "@app/commands/article/video/getUrl";
import TestContext from "@app/test/TestContext";
import ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import type { MediaStream } from "@ext/media/stream";
import { readPermission } from "@ext/security/logic/Permission/Permissions";
import User from "@ext/security/logic/User/User";
import ToolsFixture, { md, SKELETON, TOOLS_NAME } from "./toolsFixture";

const PUBLISHED = {
	...SKELETON,
	"fragments/clip.md": md("Clip", '<video path="./clip.mp4" />'),
	"fragments/clip.mp4": "fragment video",
	"fragments/internal.mp4": "a video no fragment shows",
};

const DOCS = {
	"docs/.doc-root.yaml": "title: Docs\nsyntax: xml\n",
	"docs/host.md": md("Host", '<fragment id="clip" type="workspace" branch="master"/>'),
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

/** Asks the way the player of `hostArticle` asks for a video of the workspace fragment it shows; see the images' test. */
const play = async (ctx: TestContext, src: string, hostArticle?: string, nested = false) => {
	const url = new ApiUrlCreator("/", "docs", hostArticle).getVideoUrl(
		src,
		nested ? TOOLS_NAME : "docs",
		"clip",
		"fragment",
		nested ? undefined : "workspace",
	);
	const query = Object.fromEntries(new URL(url.toString(), "http://portal.test").searchParams);
	return (await getUrl.do(getUrl.params(ctx, query, undefined))).kind;
};

let fixture: ToolsFixture;

describe("A video of a workspace fragment, asked for by a reader of the article that shows it", () => {
	beforeAll(async () => {
		fixture = new ToolsFixture(PUBLISHED, DOCS);
		// A portal, the app that runs the media module; the fixture's videos are plain files, which it does not stream.
		const portalMedia = {} as MediaStream;
		Reflect.set(getUrl, "_app", Object.assign(await fixture.start(), { portalMedia }));
	});

	afterAll(async () => {
		await fixture.dispose();
	});

	test("plays for a visitor who cannot read the tools catalog, as the fragment's image loads", async () => {
		expect(await play(visitor(), "./clip.mp4", "docs/host.md")).toBe("file");
	});

	test("plays for that visitor in a fragment inside another one", async () => {
		expect(await play(visitor(), "./clip.mp4", "docs/host.md", true)).toBe("file");
	});

	test("does not play for that visitor from an article that does not show the fragment", async () => {
		expect(await play(visitor(), "./clip.mp4", "docs/other.md")).not.toBe("file");
		expect(await play(visitor(), "./clip.mp4")).not.toBe("file");
		expect(await play(visitor(), "./clip.mp4", undefined, true)).not.toBe("file");
	});

	test("does not play for that visitor a video the fragment does not show", async () => {
		expect(await play(visitor(), "./internal.mp4", "docs/host.md")).not.toBe("file");
	});

	test("does not play for someone who cannot read the article that shows the fragment", async () => {
		expect(await play(new TestContext({ user: new Visitor() }), "./clip.mp4", "docs/host.md")).not.toBe("file");
	});
});
