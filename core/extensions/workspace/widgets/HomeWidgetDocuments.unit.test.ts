/** @jest-environment node */
import { access, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import saveSections from "@app/commands/workspace/saveSections";
import TestContext from "@app/test/TestContext";
import type FileProvider from "@core/FileProvider/model/FileProvider";
import Path from "@core/FileProvider/Path/Path";
import UiLanguage from "@ext/localization/core/model/Language";
import MarkdownFormatter from "@ext/markdown/core/edit/logic/Formatter/Formatter";
import MarkdownParser from "@ext/markdown/core/Parser/Parser";
import { HomeWidgetParserContext } from "@ext/markdown/core/Parser/ParserContext/HomeWidgetParserContext";
import type ParserContextFactory from "@ext/markdown/core/Parser/ParserContext/ParserContextFactory";
import { WidgetsAsset } from "../assets/WidgetsAsset";
import { parseSections } from "../layout/parseSections";
import { validWidgetDocuments } from "../layout/widgetDocuments";
import type { ContentNode, ContentWidgetLayoutItem, WorkspaceConfig } from "../WorkspaceConfig";
import HomeWidgetDocuments, { type SavedTextBlock } from "./HomeWidgetDocuments";

const id = "12345678-1234-1234-1234-123456789abc";
let root: string;
let assets: WidgetsAsset;
let contexts: ParserContextFactory;
let fp: FileProvider;
beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), "gramax-widgets-"));
	const pathOf = (path: Path) => join(root, path.value);
	fp = {
		exists: async (path: Path) =>
			access(pathOf(path)).then(
				() => true,
				() => false,
			),
		read: async (path: Path) => readFile(pathOf(path), "utf8"),
		readAsBinary: async (path: Path) => readFile(pathOf(path)),
		write: async (path: Path, data: string | Buffer) => {
			await mkdir(join(pathOf(path), ".."), { recursive: true });
			await writeFile(pathOf(path), data);
		},
		readdir: async (path: Path) => readdir(pathOf(path)),
		delete: async (path: Path) => rm(pathOf(path), { recursive: true, force: true }),
		createRootPathIfNeed: async () => {},
	} as unknown as FileProvider;
	assets = new WidgetsAsset(fp);
	const parser = new MarkdownParser();
	const formatter = new MarkdownFormatter();
	contexts = {
		fromHomeWidget: async (path: Path) =>
			new HomeWidgetParserContext(
				path,
				Path.empty,
				UiLanguage.ru,
				"",
				null,
				(mail) => ({ name: mail, mail, id: mail }),
				null,
				null,
				fp,
				parser,
				formatter,
			),
	} as unknown as ParserContextFactory;
});
afterEach(async () => {
	await rm(root, { recursive: true, force: true });
});
const documents = () => new HomeWidgetDocuments(assets, contexts, UiLanguage.ru);
const widget = (document: ContentNode): ContentWidgetLayoutItem & { props: { document: ContentNode } } => ({
	type: "widget",
	widget: "content",
	id,
	w: 2,
	h: 4,
	props: { document },
});

test("exports only own readable text blocks with their attachments, preserving order and local files", async () => {
	await assets.setResource(id, "picture.png", Buffer.from([0, 255]));
	const own = widget({
		type: "doc",
		content: [
			{ type: "paragraph", content: [{ type: "text", text: "Own text" }] },
			{ type: "image", attrs: { src: `./${id}/picture.png` } },
		],
	});
	const second = {
		...widget({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Second" }] }] }),
		id: "22345678-1234-1234-1234-123456789abc",
	};
	const shared = { ...own, id: "32345678-1234-1234-1234-123456789abc", shared: true as const };
	const unreadable = { ...own, id: "42345678-1234-1234-1234-123456789abc", props: {} };
	const write = jest.spyOn(fp, "write");
	const stage = jest.fn(async () => "upload-ticket");
	const exported = await documents().exportManifests(
		[{ id: "__uncategorized__", items: [own, shared, unreadable, second] }],
		{},
		stage,
	);
	expect(stage).toHaveBeenCalledWith(id, "picture.png", Buffer.from([0, 255]));
	expect(exported.map((document) => document.id)).toEqual([id, second.id]);
	expect(exported[0].markdown).toContain("Own text");
	expect(exported[0].resources).toEqual({ "picture.png": "upload:upload-ticket" });
	expect(exported[1].markdown).toContain("Second");
	expect(write).not.toHaveBeenCalled();
});

test("stages only local attachments and keeps saved versions in the binary GES manifest", async () => {
	const bytes = Buffer.from([0, 255, 7]);
	await assets.setResource(id, "new.png", bytes);
	const block = widget({
		type: "doc",
		content: ["old.png", "new.png"].map((name) => ({ type: "image", attrs: { src: `./${id}/${name}` } })),
	});
	const stage = jest.fn(async () => "upload-ticket");
	const [exported] = await documents().exportManifests(
		[{ id: "__uncategorized__", items: [block] }],
		{ [id]: { "old.png": "version:old" } },
		stage,
	);
	expect(stage).toHaveBeenCalledTimes(1);
	expect(stage).toHaveBeenCalledWith(id, "new.png", bytes);
	expect(exported.resources).toEqual({ "old.png": "version:old", "new.png": "upload:upload-ticket" });
	expect(exported.markdown).toContain(`./${id}/old.png`);
});

test("saves real Markdown on disk, reloads through the real parser and retains formatting and attachment paths", async () => {
	const src = `./${id}/picture.png`;
	await assets.setResource(id, "picture.png", Buffer.from([0, 255, 80]));
	const doc: ContentNode = {
		type: "doc",
		content: [
			{ type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Widget heading" }] },
			{ type: "paragraph", content: [{ type: "text", text: "Bold text", marks: [{ type: "strong" }] }] },
			{ type: "image", attrs: { src } },
			{
				type: "paragraph",
				content: [
					{
						type: "text",
						text: "Article",
						marks: [{ type: "link", attrs: { href: "/catalog/article", resourcePath: "../article.md" } }],
					},
				],
			},
		],
	};
	await documents().write(widget(doc));
	const markdown = await readFile(join(root, `widgets/${id}.md`), "utf8");
	expect(markdown).toContain("Widget heading");
	expect(markdown).toContain("**Bold text**");
	expect(markdown).toContain(src);
	expect(markdown).toContain("/catalog/article");
	expect(markdown).not.toContain("../article.md");
	const reloaded = await documents().read(id);
	expect(JSON.stringify(reloaded)).toContain("Bold text");
	expect(JSON.stringify(reloaded)).toContain(src);
	await documents().write(widget(reloaded));
	expect(await assets.getMarkdown(id)).toBe(markdown);
	expect(await assets.getResource(id, "picture.png")).toEqual(Buffer.from([0, 255, 80]));
	const layout = parseSections([{ id: "section", items: [widget(reloaded)] }]);
	expect(JSON.stringify(layout)).not.toContain("Bold text");
});

test("prunes unused attachments and removed blocks but keeps personal-view documents", async () => {
	const other = "22345678-1234-1234-1234-123456789abc";
	const removed = "32345678-1234-1234-1234-123456789abc";
	const saved = widget({ type: "doc", content: [{ type: "image", attrs: { src: `./${id}/keep.png` } }] });
	await documents().write(saved);
	await assets.setResource(id, "keep.png", Buffer.from("keep"));
	await assets.setResource(id, "unused.png", Buffer.from("unused"));
	await assets.setMarkdown(other, "Personal");
	await assets.setMarkdown(removed, "Removed");
	await documents().prune([saved], { items: [saved], personal: { items: [{ ...saved, id: other }] } });
	expect(await assets.resourceNames(id)).toEqual(["keep.png"]);
	expect(await assets.getMarkdown(other)).toBe("Personal");
	expect(await assets.getMarkdown(removed)).toBeNull();
});

test("retains old JSON content and migrates embedded attachments on the next save", async () => {
	const oldSrc = `resources/${"a".repeat(64)}/old.png`;
	const old = {
		...widget({
			type: "doc",
			content: [
				{ type: "paragraph", content: [{ type: "text", text: "Old document" }] },
				{ type: "image", attrs: { src: oldSrc } },
			],
		}),
		props: {
			document: {
				type: "doc",
				content: [
					{ type: "paragraph", content: [{ type: "text", text: "Old document" }] },
					{ type: "image", attrs: { src: oldSrc } },
				],
			},
			resources: { [oldSrc]: Buffer.from("old image bytes").toString("base64") },
		},
	} as ContentWidgetLayoutItem;
	const loaded = (await documents().withDocuments([old]))[0] as ContentWidgetLayoutItem & {
		props: { document: ContentNode };
	};
	expect(JSON.stringify(loaded.props.document)).toContain("Old document");
	expect(JSON.stringify(loaded.props.document)).toContain(oldSrc);
	expect(await assets.getResource(id, "old.png")).toBeNull();
	expect((loaded.props as { resources?: Record<string, string> }).resources).toEqual(old.props.resources);
	expect(await assets.getMarkdown(id)).toBeNull();
	await documents().write(loaded);
	expect(await assets.getMarkdown(id)).toContain("Old document");
	expect(await assets.getResource(id, "old.png")).toEqual(Buffer.from("old image bytes"));
	const layout = parseSections([{ id: "section", items: [loaded] }]);
	expect(JSON.stringify(layout)).not.toContain("resources");
	expect(JSON.stringify(layout)).not.toContain("Old document");
});

test("uses Markdown over old JSON and does not overwrite unreadable Markdown", async () => {
	await assets.setMarkdown(id, "Disk version");
	const old = widget({
		type: "doc",
		content: [{ type: "paragraph", content: [{ type: "text", text: "Stale JSON" }] }],
	});
	const loaded = (await documents().withDocuments([old]))[0] as ContentWidgetLayoutItem;
	expect(JSON.stringify(loaded.props.document)).toContain("Disk version");
	expect(JSON.stringify(loaded.props.document)).not.toContain("Stale JSON");
	jest.spyOn(assets, "getMarkdown").mockRejectedValue(new Error("read failure"));
	await expect(documents().write(old)).rejects.toThrow("read failure");
	expect(await readFile(join(root, `widgets/${id}.md`), "utf8")).toBe("Disk version");
});

test.each([
	"- First\n- Second\n",
	"1. First\n2. Second\n",
	"```js\nconsole.log('hello');\n```\n",
	"| A | B |\n| --- | --- |\n| One | Two |\n",
	`[Attachment](./${id}/file.pdf)\n`,
	"",
])("preserves Markdown through parse, save, reopen and save: %s", async (markdown) => {
	await assets.setMarkdown(id, markdown);
	const first = await documents().read(id);
	await documents().write(widget(first));
	const normalized = await assets.getMarkdown(id);
	const second = await documents().read(id);
	await documents().write(widget(second));
	expect(await assets.getMarkdown(id)).toBe(normalized);
	expect(second).toEqual(first);
});

test("saving does not mutate the editor's file marks or undo snapshot", async () => {
	const doc: ContentNode = {
		type: "doc",
		content: [
			{
				type: "paragraph",
				content: [
					{
						type: "text",
						text: "File",
						marks: [
							{ type: "file", attrs: { resourcePath: `./${id}/file.pdf`, href: `./${id}/file.pdf` } },
						],
					},
				],
			},
		],
	};
	const snapshot = structuredClone(doc);
	await documents().write(widget(doc));
	expect(doc).toEqual(snapshot);
	expect(await assets.getMarkdown(id)).toContain(`./${id}/file.pdf`);
});

test("a parse failure leaves the block without a savable document instead of falling back to stale JSON", async () => {
	await assets.setMarkdown(id, "Keep this file");
	const context = await contexts.fromHomeWidget(new Path(`widgets/${id}.md`), UiLanguage.ru);
	jest.spyOn(context.parser, "parse").mockRejectedValueOnce(new Error("parse failure"));
	const old = widget({
		type: "doc",
		content: [{ type: "paragraph", content: [{ type: "text", text: "Stale JSON" }] }],
	});
	const loaded = (await documents().withDocuments([old]))[0] as ContentWidgetLayoutItem;
	expect(loaded.props.document).toBeUndefined();
	expect(await assets.getMarkdown(id)).toBe("Keep this file");
});

test("the saveSections command writes Markdown, stores only layout metadata and removes files after deleting the widget", async () => {
	let config: WorkspaceConfig = { name: "Test", layout: { items: [] } };
	const save = jest.fn();
	Reflect.set(saveSections, "_app", {
		wm: {
			current: () => ({ path: () => root }),
			getWorkspaceAssets: () => ({ widgets: assets }),
			getWorkspaceConfig: () => ({
				config: {
					inner: () => config,
					update: (next: WorkspaceConfig) => {
						config = next;
					},
					save,
				},
			}),
		},
		parserContextFactory: contexts,
	});
	const item = widget({
		type: "doc",
		content: [{ type: "paragraph", content: [{ type: "text", text: "Saved by command" }] }],
	});
	await saveSections.do({ ctx: new TestContext(), scope: "global", sections: [{ id: "section", items: [item] }] });
	expect(await assets.getMarkdown(id)).toContain("Saved by command");
	expect(JSON.stringify(config)).not.toContain("Saved by command");
	expect(JSON.stringify(config)).not.toContain('"document"');
	expect(save).toHaveBeenCalledTimes(1);
	const reloaded = await documents().withDocuments(config.layout.items);
	expect(JSON.stringify(reloaded)).toContain("Saved by command");
	await saveSections.do({ ctx: new TestContext(), scope: "global", sections: [] });
	expect(await assets.getMarkdown(id)).toBeNull();
});

test("a failed legacy import cannot drop the only copy of the document from the saved configuration", async () => {
	const old = widget({
		type: "doc",
		content: [{ type: "paragraph", content: [{ type: "text", text: "Only copy" }] }],
	});
	const config: WorkspaceConfig = { name: "Test", layout: { items: [old] } };
	const update = jest.fn();
	const save = jest.fn();
	Reflect.set(saveSections, "_app", {
		wm: {
			current: () => ({ path: () => root }),
			getWorkspaceAssets: () => ({ widgets: assets }),
			getWorkspaceConfig: () => ({ config: { inner: () => config, update, save } }),
		},
		parserContextFactory: contexts,
	});
	await expect(
		saveSections.do({
			ctx: new TestContext(),
			scope: "global",
			sections: [{ id: "section", items: [{ ...old, props: {} }] }],
		}),
	).rejects.toThrow("unreadable legacy");
	expect(update).not.toHaveBeenCalled();
	expect(save).not.toHaveBeenCalled();
	expect(config.layout.items[0]).toEqual(old);
});

test("a missing saved Markdown file stays unreadable and is not recreated when rearranging catalogs", async () => {
	const missing: ContentWidgetLayoutItem = {
		type: "widget",
		widget: "content",
		id,
		w: 2,
		h: 4,
		props: { title: "Missing file" },
	};
	await assets.setResource(id, "keep.png", Buffer.from("attachment survives"));
	const loaded = (await documents().withDocuments([missing]))[0] as ContentWidgetLayoutItem;
	expect(loaded.props.document).toBeUndefined();
	await expect(documents().read(id)).rejects.toThrow("Missing widget Markdown");
	let config: WorkspaceConfig = {
		name: "Test",
		layout: { items: [{ type: "catalog", name: "a" }, missing, { type: "catalog", name: "b" }] },
	};
	const save = jest.fn();
	Reflect.set(saveSections, "_app", {
		wm: {
			current: () => ({ path: () => root }),
			getWorkspaceAssets: () => ({ widgets: assets }),
			getWorkspaceConfig: () => ({
				config: {
					inner: () => config,
					update: (next: WorkspaceConfig) => {
						config = next;
					},
					save,
				},
			}),
		},
		parserContextFactory: contexts,
	});
	await saveSections.do({
		ctx: new TestContext(),
		scope: "global",
		sections: [
			{
				id: "__uncategorized__",
				items: [{ type: "catalog", name: "b" }, loaded, { type: "catalog", name: "a" }],
			},
		],
	});
	expect(save).toHaveBeenCalledTimes(1);
	expect(config.layout.items).toEqual([{ type: "catalog", name: "b" }, missing, { type: "catalog", name: "a" }]);
	expect(await assets.getMarkdown(id)).toBeNull();
	expect(await assets.getResource(id, "keep.png")).toEqual(Buffer.from("attachment survives"));
});

test("a new unsaved block keeps its in-memory document without requiring a Markdown file", async () => {
	const fresh = widget({ type: "doc", content: [{ type: "paragraph" }] });
	const loaded = (await documents().withDocuments([fresh]))[0] as ContentWidgetLayoutItem;
	expect(loaded.props.document).toEqual(fresh.props.document);
	expect(await assets.getMarkdown(id)).toBeNull();
	await documents().write(loaded as ContentWidgetLayoutItem & { props: { document: ContentNode } });
	expect(await assets.getMarkdown(id)).not.toBeNull();
});

test.each([
	{ type: "doc", content: [{ type: "video", attrs: { path: "javascript:alert(1)" } }] },
	{ type: "doc", content: [{ type: "image", attrs: { src: "data:text/html,evil" } }] },
	{
		type: "doc",
		content: [
			{
				type: "paragraph",
				content: [
					{ type: "text", text: "x", marks: [{ type: "link", attrs: { href: "javascript:alert(1)" } }] },
				],
			},
		],
	},
	{ type: "paragraph" },
])("rejects unsafe parsed and legacy documents before returning them to a page: %j", async (tree) => {
	await assets.setMarkdown(id, "malicious source");
	const context = await contexts.fromHomeWidget(new Path(`widgets/${id}.md`), UiLanguage.ru);
	jest.spyOn(context.parser, "parse").mockResolvedValueOnce({ tree: tree } as never);
	const item = widget(tree as ContentNode);
	expect(((await documents().withDocuments([item]))[0] as ContentWidgetLayoutItem).props.document).toBeUndefined();
	await assets.delete(id);
	expect(((await documents().withDocuments([item]))[0] as ContentWidgetLayoutItem).props.document).toBeUndefined();
});

test("shares parsed trees between page requests, detects external edits, and isolates returned copies", async () => {
	await assets.setMarkdown(id, "First version");
	const context = await contexts.fromHomeWidget(new Path(`widgets/${id}.md`), UiLanguage.ru);
	const parse = jest.spyOn(context.parser, "parse");
	const first = await documents().read(id);
	first.content = [];
	expect(JSON.stringify(await documents().read(id))).toContain("First version");
	expect(parse).toHaveBeenCalledTimes(1);
	await writeFile(join(root, `widgets/${id}.md`), "Changed outside Gramax");
	expect(JSON.stringify(await documents().read(id))).toContain("Changed outside Gramax");
	expect(parse).toHaveBeenCalledTimes(2);
	await new HomeWidgetDocuments(assets, contexts, UiLanguage.en).read(id);
	expect(parse).toHaveBeenCalledTimes(3);
});

test("legacy display and export write no files; saving migrates bytes without pruning their new paths", async () => {
	const src = `resources/${"a".repeat(64)}/old.png`;
	const legacy = {
		...widget({ type: "doc", content: [{ type: "image", attrs: { src } }] }),
		props: {
			document: { type: "doc", content: [{ type: "image", attrs: { src } }] } as ContentNode,
			resources: { [src]: Buffer.from("legacy bytes").toString("base64") },
		},
	};
	const write = jest.spyOn(fp, "write");
	const loaded = (await documents().withDocuments([legacy]))[0] as typeof legacy;
	const [exported] = await documents().exportChanged([{ id: "__uncategorized__", items: [loaded] }]);
	expect(exported.markdown).toContain(`./${id}/old.png`);
	expect(exported.resources["old.png"]).toBe(legacy.props.resources[src]);
	expect(write).not.toHaveBeenCalled();
	const saving = documents();
	await saving.write(loaded);
	await saving.prune([loaded], { items: [loaded] });
	expect(await assets.getResource(id, "old.png")).toEqual(Buffer.from("legacy bytes"));
	expect(await assets.getMarkdown(id)).toContain(`./${id}/old.png`);
	expect(loaded.props.document).toEqual(legacy.props.document);
});

test("legacy export and save keep differently-cased attachment names portable without losing bytes", async () => {
	const first = `resources/${"a".repeat(64)}/Image.png`;
	const second = `resources/${"b".repeat(64)}/image.png`;
	const third = `resources/${"c".repeat(64)}/IMAGE.png`;
	const legacy = {
		...widget({ type: "doc", content: [first, second, third].map((src) => ({ type: "image", attrs: { src } })) }),
		props: {
			document: {
				type: "doc",
				content: [first, second, third].map((src) => ({ type: "image", attrs: { src } })),
			} as ContentNode,
			resources: {
				[first]: Buffer.from("first").toString("base64"),
				[second]: Buffer.from("second").toString("base64"),
				[third]: Buffer.from("first").toString("base64"),
			},
		},
	};
	// Reuse an existing file's spelling and bytes, including when the legacy source differs in case.
	await assets.setResource(id, "ImAgE.png", Buffer.from("first"));
	const write = jest.spyOn(fp, "write");
	const loaded = (await documents().withDocuments([legacy]))[0] as typeof legacy;
	const [exported] = await documents().exportChanged([{ id: "__uncategorized__", items: [loaded] }]);
	expect(write).not.toHaveBeenCalled();
	expect(validWidgetDocuments([exported], [legacy])).toBe(true);
	expect(exported.resources).toEqual({
		"ImAgE.png": Buffer.from("first").toString("base64"),
		"image-2.png": Buffer.from("second").toString("base64"),
	});
	expect(exported.markdown).toContain(`./${id}/ImAgE.png`);
	expect(exported.markdown).toContain(`./${id}/image-2.png`);
	const saving = documents();
	await saving.write(loaded);
	await saving.prune([loaded], { items: [loaded] });
	expect(await assets.getResource(id, "ImAgE.png")).toEqual(Buffer.from("first"));
	expect(await assets.getResource(id, "image-2.png")).toEqual(Buffer.from("second"));
});

test("pruning keeps attachment directory casing on case-insensitive filesystems", async () => {
	const saved = widget({ type: "doc", content: [{ type: "image", attrs: { src: `./${id}/image.png` } }] });
	await assets.setResource(id, "Image.png", Buffer.from("keep"));
	await assets.setResource(id, "unused.png", Buffer.from("remove"));
	await documents().prune([saved], { items: [saved] });
	expect(await assets.getResource(id, "Image.png")).toEqual(Buffer.from("keep"));
	expect(await assets.getResource(id, "unused.png")).toBeNull();
});

test.each([42, [], { "old.png": 42 }, { "old.png": "not base64!" }])(
	"malformed legacy resources show an unreadable block instead of crashing the page: %j",
	async (resources) => {
		const legacy = {
			...widget({ type: "doc", content: [{ type: "paragraph" }] }),
			props: {
				document: { type: "doc", content: [{ type: "paragraph" }] },
				resources,
			},
		} as unknown as ContentWidgetLayoutItem;
		const loaded = (await documents().withDocuments([legacy]))[0] as ContentWidgetLayoutItem;
		expect(loaded.props.document).toBeUndefined();
		expect(loaded.props.resources).toBeUndefined();
		expect(await assets.getMarkdown(id)).toBeNull();
	},
);

const version1 = "1".repeat(64);
const version2 = "2".repeat(64);

it("isolates resource caches by version when an old download finishes late", async () => {
	await assets.setCloudContent(id, { hash: version1, resourceNames: ["image.png"] });
	await assets.setCloudResource(id, version1, "image.png", Buffer.from("old"));
	expect((await assets.getResource(id, "image.png"))?.toString()).toBe("old");
	await assets.setCloudContent(id, { hash: version2, resourceNames: ["image.png"] });
	await assets.setCloudResource(id, version1, "image.png", Buffer.from("late old download"));
	expect(await assets.getResource(id, "image.png")).toBeNull();
	await assets.setCloudResource(id, version2, "image.png", Buffer.from("new"));
	expect((await assets.getResource(id, "image.png"))?.toString()).toBe("new");
});

it("ignores cached metadata whose version is not a content hash", async () => {
	await assets.setCloudContent(id, { hash: "../escape", resourceNames: [] });
	expect(await assets.getCloudContent(id)).toBeNull();
	expect(() => assets.setCloudResource(id, "../escape", "image.png", Buffer.from("x"))).toThrow();
});

it("reserves cloud attachment names before their bytes are downloaded", async () => {
	await assets.setCloudContent(id, { hash: version1, resourceNames: ["image.png"] });
	const name = await assets.addResource(id, "image.png", Buffer.from("new image"));
	expect(name).not.toBe("image.png");
	expect((await assets.getResource(id, name))?.toString()).toBe("new image");
});

describe("exportChanged", () => {
	const loadResource = jest.fn(async () => Buffer.from("downloaded"));
	const cloudDocuments = () => new HomeWidgetDocuments(assets, contexts, UiLanguage.ru, loadResource);
	const page = (block: SavedTextBlock) => [{ id: "__uncategorized__", items: [block] }];
	const withText = (text: string): ContentNode => ({
		type: "doc",
		content: [
			{ type: "paragraph", content: [{ type: "text", text }] },
			{ type: "image", attrs: { src: `./${id}/picture.png` } },
		],
	});
	const syncedBlock = async (): Promise<SavedTextBlock> => {
		const block = { ...widget(withText("Synced")), hash: version1 };
		await documents().write(block);
		await assets.setCloudContent(id, { hash: version1, resourceNames: ["picture.png"] });
		return block;
	};
	beforeEach(() => loadResource.mockClear());

	it("leaves out a block unchanged since its cached version and downloads none of its attachments", async () => {
		const block = await syncedBlock();
		expect(await cloudDocuments().exportChanged(page(block))).toEqual([]);
		expect(loadResource).not.toHaveBeenCalled();
	});

	it("exports an edited block and downloads the attachments this device never loaded", async () => {
		const block = await syncedBlock();
		const edited = { ...block, props: { document: withText("Edited") } };
		const [exported] = await cloudDocuments().exportChanged(page(edited));
		expect(exported.markdown).toContain("Edited");
		expect(exported.resources).toEqual({ "picture.png": Buffer.from("downloaded").toString("base64") });
		expect(loadResource).toHaveBeenCalledWith(id, "picture.png");
	});

	it.each([
		{ local: "cloud", cached: "cloud", changed: false },
		{ local: "edited", cached: "cloud", changed: true },
		{ local: "edited", cached: undefined, changed: true },
	])("compares a local attachment with its cached copy: %j", async ({ local, cached, changed }) => {
		const block = await syncedBlock();
		await assets.setResource(id, "picture.png", Buffer.from(local));
		if (cached) await assets.setCloudResource(id, version1, "picture.png", Buffer.from(cached));
		const exported = await cloudDocuments().exportChanged(page(block));
		expect(exported.map((document) => document.resources)).toEqual(
			changed ? [{ "picture.png": Buffer.from(local).toString("base64") }] : [],
		);
		expect(loadResource).not.toHaveBeenCalled();
	});

	it.each<[string, (block: SavedTextBlock) => SavedTextBlock]>([
		["a new block", ({ hash: _hash, ...block }) => block],
		["a block of another version", (block) => ({ ...block, hash: version2 })],
		[
			"a block with legacy attachments",
			(block) => ({
				...block,
				props: { ...block.props, resources: { [`resources/${"a".repeat(64)}/old.png`]: "AP8=" } },
			}),
		],
	])("exports %s", async (_name, change) => {
		const block = await syncedBlock();
		await assets.setCloudResource(id, version1, "picture.png", Buffer.from("cloud"));
		const exported = await cloudDocuments().exportChanged(page(change(block)));
		expect(exported.map((document) => document.id)).toEqual([id]);
	});
});
