import get from "@app/commands/article/resource/get";
import TestContext from "@app/test/TestContext";
import Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import parseContent from "@core/FileStructue/Article/parseContent";
import ToolsFixture, { md, SKELETON } from "./toolsFixture";

const PUBLISHED = {
	...SKELETON,
	"fragments/pic.md": md("Pic", "Before the image\n\n![](./pic.png)"),
	"fragments/pic.png": "fragment image",
};

const DOCS = {
	"docs/.doc-root.yaml": "title: Docs\nsyntax: xml\n",
	"docs/a.md": md(
		"A",
		'<fragment id="pic" type="workspace" branch="master"/>\n\n<fragment id="local"/>\n\n![](./own.png)',
	),
	"docs/own.png": "own image",
	"docs/.gramax/fragments/local.md": md("Local", "![](./local.png)"),
	"docs/.gramax/fragments/local.png": "catalog fragment image",
};

type ImageAttrs = { src: string; renderSrc?: string | null };

let fixture: ToolsFixture;
const ctx = new TestContext();

/** The images of a render tree, the fragments' among them, as the page gets them from the server. */
const imagesOf = (node: unknown, found: ImageAttrs[] = []): ImageAttrs[] => {
	if (!node || typeof node !== "object") return found;
	const { name, attributes } = node as { name?: string; attributes?: ImageAttrs };
	if (name === "Image") found.push(attributes);
	for (const value of Object.values(node)) imagesOf(value, found);
	return found;
};

const pageImages = async () => {
	const { parser, parserContextFactory } = fixture.app;
	const docs = await fixture.current.getContextlessCatalog("docs");
	const article = docs.findItemByItemPath<Article>(new Path("docs/a.md"));
	await parseContent(article, docs, ctx, parser, parserContextFactory);
	const images = await article.parsedContent.read((content) => imagesOf(content.renderTree));
	return new Map(images.map((image) => [image.src, image]));
};

const load = async (query: Record<string, string>) => {
	const result = await get.do(get.params(ctx, query, undefined));
	return result?.hashItem ? (await result.hashItem.getContentAsBinary()).toString() : null;
};

const loadByUrl = (url: string) => load(Object.fromEntries(new URL(url, "http://portal.test").searchParams));

const loadWorkspaceImage = () =>
	load({ src: "./pic.png", catalogName: "docs", articlePath: "pic", providerType: "fragment", scope: "workspace" });

const startFixture = async () => {
	fixture = new ToolsFixture(PUBLISHED, DOCS);
	const app = await fixture.start();
	Reflect.set(get, "_app", app);
};

describe("Images of a page on a server-rendered portal", () => {
	beforeAll(startFixture);

	afterAll(async () => {
		await fixture.dispose();
	});

	test("an image of the article itself loads through the address the server gives it", async () => {
		const own = (await pageImages()).get("./own.png");

		expect(own.renderSrc).toBeTruthy();
		expect(await loadByUrl(own.renderSrc)).toBe("own image");
	});

	test("an image of the catalog's own fragment loads through the address the server gives it", async () => {
		const local = (await pageImages()).get("./local.png");

		expect(local.renderSrc).toBeTruthy();
		expect(await loadByUrl(local.renderSrc)).toBe("catalog fragment image");
	});

	test("an image of a workspace fragment is left to the page, which asks with the fragment's scope", async () => {
		const image = (await pageImages()).get("./pic.png");

		expect(image.renderSrc ?? null).toBeNull();
		expect(await loadWorkspaceImage()).toBe("fragment image");
	});
});

describe("A workspace fragment whose image was asked for before any page embedding it was parsed", () => {
	beforeAll(startFixture);

	afterAll(async () => {
		await fixture.dispose();
	});

	test("is still left to the page", async () => {
		expect(await loadWorkspaceImage()).toBe("fragment image");

		const image = (await pageImages()).get("./pic.png");

		expect(image.renderSrc ?? null).toBeNull();
	});
});
