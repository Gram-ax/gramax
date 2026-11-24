import type ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import FetchService from "@core-ui/ApiServices/FetchService";
import type { ResourceServiceType } from "@core-ui/ContextServices/ResourceService/ResourceService";
import type { ClipboardOrigin } from "@ext/markdown/elements/copyArticles/handlers/clipboardOrigin";
import type { GramaxClipboardData } from "@ext/markdown/elements/copyArticles/handlers/copy";
import {
	copyPastedFiles,
	dropsWithLostFile,
	getMissingFiles,
	getUnusedCopies,
	isLostFile,
	pointMarkToCopiedFile,
	pointToCopiedFile,
	withoutLostFiles,
} from "@ext/markdown/elements/copyArticles/handlers/paste/copyPastedFiles";
import { Fragment, Schema } from "@tiptap/pm/model";

// biome-ignore lint/style/useNamingConvention: expected
jest.mock("@core-ui/ApiServices/FetchService", () => ({ __esModule: true, default: { fetch: jest.fn() } }));

const fetchMock = FetchService.fetch as jest.Mock;

const schema = new Schema({
	nodes: {
		doc: { content: "block+" },
		paragraph: { group: "block", content: "text*" },
		image: { group: "block", atom: true, attrs: { src: { default: "" } } },
		drawio: { group: "block", atom: true, attrs: { src: { default: "" } } },
		openapi: { group: "block", atom: true, attrs: { src: { default: "" } } },
		video: { group: "block", atom: true, attrs: { path: { default: null }, cover: { default: null } } },
		text: { group: "inline" },
	},
	marks: { file: { attrs: { resourcePath: {}, href: { default: null } } } },
});

const origin: ClipboardOrigin = { domain: "https://gramax.example", workspace: "/workspaces/a" };
const copyData = {
	copyPath: "docs/guides/source",
	source: { catalogName: "docs", articlePath: "docs/guides/source.md", origin },
	copiedAt: 1000,
	copyId: "1000-copy",
} as GramaxClipboardData;

const apiUrlCreator = {
	copyArticleResources: () => "copy-url",
	getArticleResource: (path: string) => `/api/${path}`,
} as unknown as ApiUrlCreator;
const resourceService = { id: undefined, provider: undefined } as ResourceServiceType;

const fragment = schema.nodes.doc.create(null, [
	schema.nodes.image.create({ src: "./pic.png" }),
	schema.nodes.drawio.create({ src: "../other/scheme.svg" }),
	schema.nodes.image.create({ src: "https://example.com/web.png" }),
	schema.nodes.image.create({ src: "//cdn.example.com/web.png" }),
	schema.nodes.image.create({ src: "./pic.png" }),
]);

beforeEach(() => jest.clearAllMocks());

describe("Copies a paste leaves behind", () => {
	const pasted = {
		copied: new Map([
			["./pic.png", "./pic-2.png"],
			["./api.yaml", "./api/api.yaml"],
			["./lost.png", null],
		]),
		bundled: { "./api/api.yaml": ["./api/parts/user.yaml"] },
	};

	test("are all deleted, with the files of a spec, when nothing landed", () => {
		expect(getUnusedCopies(pasted)).toEqual(["./pic-2.png", "./api/api.yaml", "./api/parts/user.yaml"]);
	});

	test("are the ones the article does not show once it landed", () => {
		const landed = schema.nodes.doc.create(null, [schema.nodes.openapi.create({ src: "./api/api.yaml" })]);

		expect(getUnusedCopies(pasted, landed)).toEqual(["./pic-2.png"]);
	});
});

describe("Files of a pasted fragment", () => {
	test("are copied with one request that carries the source, the moment and id of the copy and each file once", async () => {
		fetchMock.mockResolvedValue({ ok: true, json: async () => ({ paths: ["./pic-2.png", null] }) });

		const { copied } = await copyPastedFiles(fragment, copyData, origin, apiUrlCreator, resourceService);

		expect(fetchMock).toHaveBeenCalledTimes(1);
		expect(JSON.parse(fetchMock.mock.calls[0][1])).toEqual({
			source: copyData.source,
			copiedAt: 1000,
			copyId: "1000-copy",
			paths: ["./pic.png", "../other/scheme.svg"],
			openApi: [],
		});
		expect([...copied]).toEqual([
			["./pic.png", "./pic-2.png"],
			["../other/scheme.svg", null],
		]);
		expect(getMissingFiles(copied)).toEqual(["scheme.svg"]);
	});

	test("point to their copies, and a file not found is lost", async () => {
		fetchMock.mockResolvedValue({ ok: true, json: async () => ({ paths: ["./pic-2.png", null] }) });
		const { copied } = await copyPastedFiles(fragment, copyData, origin, apiUrlCreator, resourceService);
		const [picture, scheme, web] = [fragment.child(0), fragment.child(1), fragment.child(2)];

		expect(pointToCopiedFile(picture, picture.attrs, copied).src).toBe("./pic-2.png");
		expect(pointToCopiedFile(web, web.attrs, copied).src).toBe("https://example.com/web.png");
		expect(isLostFile(scheme.attrs.src, copied)).toBe(true);
		expect(isLostFile(picture.attrs.src, copied)).toBe(false);
		expect(isLostFile(web.attrs.src, copied)).toBe(false);
	});

	test("are all missing when the backend does not answer", async () => {
		fetchMock.mockResolvedValue({ ok: false });

		const { copied } = await copyPastedFiles(fragment, copyData, origin, apiUrlCreator, resourceService);

		expect(getMissingFiles(copied)).toEqual(["pic.png", "scheme.svg"]);
	});

	test.each([
		["another workspace", { ...origin, workspace: "/workspaces/b" }],
		["another server", { ...origin, domain: "https://other.example" }],
	])("copied in %s are not looked up, a same-named catalog there may hold other files", async (_, target) => {
		const { copied } = await copyPastedFiles(fragment, copyData, target, apiUrlCreator, resourceService);

		expect(fetchMock).not.toHaveBeenCalled();
		expect(getMissingFiles(copied)).toEqual(["pic.png", "scheme.svg"]);
	});

	test("copied in another workspace are written from the bytes the copy carried, a file not loaded stays lost", async () => {
		const setResource = jest.fn(async (name: string, _data: Buffer) => `./${name}`);
		const carried = { ...copyData, loadedFiles: { "./pic.png": Buffer.from("png").toString("base64") } };
		const target = { ...origin, workspace: "/workspaces/b" };

		const { copied } = await copyPastedFiles(fragment, carried, target, apiUrlCreator, {
			...resourceService,
			setResource,
		});

		expect(fetchMock).not.toHaveBeenCalled();
		expect(setResource).toHaveBeenCalledTimes(1);
		expect(setResource.mock.calls[0][0]).toBe("pic.png");
		expect(Buffer.from(setResource.mock.calls[0][1]).toString()).toBe("png");
		expect([...copied]).toEqual([
			["./pic.png", "./pic.png"],
			["../other/scheme.svg", null],
		]);
	});

	test("the source did not give are written from the bytes the copy carried", async () => {
		fetchMock.mockResolvedValue({ ok: true, json: async () => ({ paths: ["./pic-2.png", null] }) });
		const setResource = jest.fn(async () => "./scheme-2.svg");
		const carried = {
			...copyData,
			loadedFiles: {
				"./pic.png": Buffer.from("png").toString("base64"),
				"../other/scheme.svg": Buffer.from("svg").toString("base64"),
			},
		};

		const { copied } = await copyPastedFiles(fragment, carried, origin, apiUrlCreator, {
			...resourceService,
			setResource,
		});

		expect(setResource).toHaveBeenCalledTimes(1);
		expect([...copied]).toEqual([
			["./pic.png", "./pic-2.png"],
			["../other/scheme.svg", "./scheme-2.svg"],
		]);
	});

	test("include attached files, whose links point to their copies or go when the file is lost", async () => {
		const report = schema.marks.file.create({ resourcePath: "./report.pdf" });
		const lost = schema.marks.file.create({ resourcePath: "./lost.pdf" });
		const withAttachments = schema.nodes.doc.create(null, [
			schema.nodes.paragraph.create(null, [schema.text("report", [report]), schema.text(" lost", [lost])]),
		]);
		fetchMock.mockResolvedValue({ ok: true, json: async () => ({ paths: ["./report-2.pdf", null] }) });

		const { copied } = await copyPastedFiles(withAttachments, copyData, origin, apiUrlCreator, resourceService);

		expect(JSON.parse(fetchMock.mock.calls[0][1]).paths).toEqual(["./report.pdf", "./lost.pdf"]);
		expect(pointMarkToCopiedFile(report, copied, apiUrlCreator).attrs).toEqual({
			resourcePath: "./report-2.pdf",
			href: "/api/./report-2.pdf",
		});
		expect(pointMarkToCopiedFile(lost, copied, apiUrlCreator)).toBeNull();
	});

	test("send OpenAPI specs apart, to be copied with the files they refer to", async () => {
		const withSpec = schema.nodes.doc.create(null, [schema.nodes.openapi.create({ src: "./api.yaml" })]);
		fetchMock.mockResolvedValue({ ok: true, json: async () => ({ paths: ["./api/api.yaml"] }) });

		await copyPastedFiles(withSpec, copyData, origin, apiUrlCreator, resourceService);

		expect(JSON.parse(fetchMock.mock.calls[0][1])).toMatchObject({
			paths: ["./api.yaml"],
			openApi: ["./api.yaml"],
		});
	});
});

describe("The cover of a pasted video", () => {
	const video = (cover: string | null) => schema.nodes.video.create({ path: "./clip.mp4", cover });

	test("is copied as any picture is, and the video points to its copy", async () => {
		fetchMock.mockResolvedValue({ ok: true, json: async () => ({ paths: ["./shot-2.png"] }) });
		const pasted = schema.nodes.doc.create(null, [video("./shot.png")]);

		const { copied } = await copyPastedFiles(pasted, copyData, origin, apiUrlCreator, resourceService);

		expect(JSON.parse(fetchMock.mock.calls[0][1]).paths).toEqual(["./shot.png"]);
		const node = pasted.firstChild;
		expect(pointToCopiedFile(node, node.attrs, copied)).toEqual({ path: "./clip.mp4", cover: "./shot-2.png" });
	});

	test("lost, leaves the video without a cover rather than leaving the video out", () => {
		const node = video("./shot.png");
		const copied = new Map([["./shot.png", null]]);

		expect(dropsWithLostFile(node)).toBe(false);
		expect(pointToCopiedFile(node, node.attrs, copied)).toEqual({ path: "./clip.mp4", cover: null });
	});

	test("given by a link is not a file of the catalog", async () => {
		const pasted = schema.nodes.doc.create(null, [video("https://example.com/shot.png")]);

		expect((await copyPastedFiles(pasted, copyData, origin, apiUrlCreator, resourceService)).copied).toEqual(
			new Map(),
		);
		expect(fetchMock).not.toHaveBeenCalled();
	});
});

describe("What is left of a pasted element without its lost files", () => {
	const articleSchema = new Schema({
		nodes: {
			doc: { content: "paragraph block+" },
			paragraph: { group: "block", content: "text*" },
			image: { group: "block", atom: true, attrs: { src: { default: "" } } },
			table: { group: "block", content: "tableRow+", tableRole: "table" },
			tableRow: { content: "tableCell*", tableRole: "row" },
			tableCell: { content: "block+", tableRole: "cell", attrs: { colspan: { default: 1 } } },
			note: { group: "block", content: "block+" },
			text: { group: "inline" },
		},
	});
	const { doc, paragraph, tableCell, note } = articleSchema.nodes;

	test("the fragment keeps the text pasted along with a lost picture", () => {
		const fragment = doc.create(null, [paragraph.create(null, articleSchema.text("caption"))]);

		const left = withoutLostFiles(fragment, fragment.attrs, fragment.content);

		expect(left?.textContent).toBe("caption");
	});

	test("the fragment is not pasted when nothing is left of it", () => {
		const fragment = doc.create(null, [paragraph.create()]);

		expect(withoutLostFiles(fragment, fragment.attrs, Fragment.empty)).toBeNull();
	});

	test("a table cell stays empty, so the cells after it keep their columns", () => {
		const cell = tableCell.create({ colspan: 2 }, [paragraph.create()]);

		const left = withoutLostFiles(cell, cell.attrs, Fragment.empty);

		expect(left?.type.name).toBe("tableCell");
		expect(left?.attrs.colspan).toBe(2);
		expect(left?.childCount).toBe(1);
	});

	test("a block left empty is not pasted", () => {
		const block = note.create(null, [paragraph.create()]);

		expect(withoutLostFiles(block, block.attrs, Fragment.empty)).toBeNull();
	});
});
