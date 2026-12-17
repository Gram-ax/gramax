jest.mock("../../core/agentMode", () => ({ getAgentMode: () => "full" }));

import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type CommandTree, createCommands } from "@app/commands";
import { getConfig } from "@app/config/AppConfig";
import getApp from "@app/node/app";
import Context from "@app/test/TestContext";
import type Application from "@app/types/Application";
import Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import { beginArticleWrite } from "@core/FileStructue/Article/pendingArticleWrite";
import { AgentFileHandler } from "../parser/agentFileHandler";
import type { ToolExecutionContext } from "../tool";
import { DocumentRevisionStore } from "../utils/documentRevision";
import { runReadCatalogItem } from "./readCatalogItem";
import { runReadDocument } from "./readDocument";
import { runReplaceCatalogItem } from "./replaceCatalogItem";
import { runWriteCatalogItem } from "./writeCatalogItem";

const context = new Context();
const handles = new AgentFileHandler();
const revisions = new DocumentRevisionStore();
const sessionId = "copy-test";
let root: string;
let app: Application;
let commands: CommandTree;
const source = { catalogName: "source", itemPath: "source" };
const target = { catalogName: "target", itemPath: "target" };
const emptyArticle = { catalogName: "target", itemPath: "empty-article" };
const composed = { catalogName: "target", itemPath: "composed" };
const edited = { catalogName: "target", itemPath: "edited" };
const sourceBody = "Первый абзац\n\n```text\n[пример](./code.txt)\n```\n\n![Иконка](./icon.svg)";
const targetBody = 'До <comment id="keep">якорь</comment>\n\nПосле';
const file = (title: string, body: string) => `---\ntitle: ${title}\n---\n\n${body}\n`;

beforeAll(async () => {
	root = await mkdtemp(join(tmpdir(), "gramax-copy-"));
	process.env.ROOT_PATH = root;
	delete global.app;
	delete global.commands;
	delete global.config;
	getConfig().isReadOnly = false;
	await Promise.all(
		["source", "target"].map(async (name) => {
			await mkdir(join(root, name));
			await writeFile(join(root, name, ".doc-root.yaml"), `title: ${name}\nurl: ${name}\n`);
		}),
	);
	await writeFile(join(root, "source", "source.md"), file("Источник", sourceBody));
	await writeFile(
		join(root, "source", "icon.svg"),
		'<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" />',
	);
	await writeFile(join(root, "target", "target.md"), file("Цель", targetBody));
	await writeFile(join(root, "target", "empty-article.md"), file("Копия", ""));
	await writeFile(join(root, "target", "composed.md"), file("Новая статья", ""));
	await writeFile(
		join(root, "target", "tabs.md"),
		file("Вкладки", '<tabs>\n\n  <tab name="A">\n\n    ## Section\n\n    Old text\n  </tab>\n</tabs>'),
	);
	await writeFile(join(root, "target", "diagrams.md"), file("Диаграммы", ""));
	await writeFile(join(root, "target", "empty-text.md"), file("Текст", ""));
	await writeFile(join(root, "target", "empty-markdown.md"), file("Markdown", ""));
	await writeFile(
		join(root, "target", "edited.md"),
		file("Замена", `${targetBody}\n\nМесто замены\n\nМесто для notes.txt\n\nМесто для notes.md`),
	);
	app = await getApp();
	commands = createCommands(app);
	jest.spyOn(app.agentManager.sessions, "fileHandles").mockReturnValue(handles);
	jest.spyOn(app.agentManager.sessions, "documentRevisions").mockReturnValue(revisions);
}, 60000);

afterAll(async () => {
	jest.restoreAllMocks();
	delete global.app;
	delete global.commands;
	delete global.config;
	if (root) await rm(root, { recursive: true, force: true });
});

const tool = (input: unknown): ToolExecutionContext => ({ app, commands, ctx: context, sessionId, input, tools: [] });
const read = async (address: typeof source) => {
	const result = await runReadCatalogItem(tool(address));
	expect(result).toMatchObject({ ok: true });
	expect(result.data).not.toHaveProperty("revision");
	return result.data as { content: string; firstBodyLine: number; totalLines: number };
};

const markerFor = (address: string, fromLine: number, toLine = fromLine) =>
	`[Копировать](@copy/${address}#L${fromLine}-L${toLine})`;

const copy = async (fromLine: number, toLine: number) => {
	await read(source);
	const to = await read(target);
	const marker = markerFor("source/source", fromLine, toLine);
	return runWriteCatalogItem(
		tool({
			...target,
			content: `${to.content.trimEnd()}\n\n${marker}`,
		}),
	);
};

test("rejects copying from an article that has not been read yet", async () => {
	const marker = markerFor("source/source", 5, 5);
	await expect(
		runReplaceCatalogItem(
			tool({
				...target,
				oldContent: "После",
				newContent: `${marker}\n\nПосле`,
				replaceAll: false,
			}),
		),
	).resolves.toMatchObject({
		ok: false,
		error: expect.stringContaining("not been read"),
	});
});

test("inserts a whole block before a neighboring paragraph without changing the existing text", async () => {
	const from = await read(source);
	await read(target);
	const marker = markerFor("source/source", from.firstBodyLine + 2, from.firstBodyLine + 4);
	const result = await runReplaceCatalogItem(
		tool({
			...target,
			oldContent: "После",
			newContent: `${marker}\n\nПосле`,
			replaceAll: false,
		}),
	);
	expect(result).toMatchObject({ ok: true, data: { replacedCount: 1 } });
	expect((await read(target)).content).toContain(
		'До <comment id="keep">якорь</comment>\n\n```text\n[пример](./code.txt)\n```\n\nПосле',
	);
	expect((await read(source)).content).toBe(from.content);
});

test("rejects invalid source ranges and a stale target before changing the article", async () => {
	const from = await read(source);
	const to = await read(target);
	await expect(copy(from.firstBodyLine + 3, from.firstBodyLine + 4)).resolves.toMatchObject({
		ok: false,
		error: expect.stringContaining("block boundary"),
	});
	await expect(copy(1, 1)).resolves.toMatchObject({ ok: false, error: expect.stringContaining("frontmatter") });
	await expect(copy(from.firstBodyLine, from.totalLines + 1)).resolves.toMatchObject({
		ok: false,
		error: expect.stringContaining("Source range"),
	});

	const targetCatalog = await app.wm.current().getCatalog(target.catalogName, context);
	const targetArticle = targetCatalog.findItemByItemPath<Article>(
		targetCatalog.getItemRefPath(new Path("target.md")),
	);
	const originalTargetBody = await targetArticle.getContent();
	await targetArticle.updateContent(`${originalTargetBody}\n\nПравка пользователя`);
	try {
		const marker = markerFor("source/source", from.firstBodyLine, from.firstBodyLine);
		await expect(
			runWriteCatalogItem(tool({ ...target, content: `${to.content.trimEnd()}\n\n${marker}` })),
		).resolves.toMatchObject({
			ok: false,
			error: expect.stringContaining("Target changed"),
		});
	} finally {
		await targetArticle.updateContent(originalTargetBody);
	}
	expect((await read(target)).content).toBe(to.content);
});

test("copies the entire article body, including its image, with one marker", async () => {
	const from = await read(source);
	const to = await read(emptyArticle);
	const marker = markerFor("source/source", from.firstBodyLine, from.totalLines);
	const written = await runWriteCatalogItem(
		tool({ ...emptyArticle, content: `${to.content.trimEnd()}\n\n${marker}` }),
	);
	expect(written).toMatchObject({ ok: true, data: { copiedFiles: expect.any(Array) } });

	const stored = await readFile(join(root, "target", "empty-article.md"), "utf8");
	const image = /!\[Иконка\]\(\.\/[^)]+\.svg\)/;
	expect(stored).toMatch(image);
	expect(stored).toContain("title: Копия");
	expect(stored.replace(image, "![Иконка](./icon.svg)")).toContain(sourceBody);
});

test.each([
	{
		filename: "notes.txt",
		content: "# Не заголовок\n<comment>Пример</comment>",
		fromLine: 1,
		toLine: 2,
		stored: "\\# Не заголовок\n&lt;comment&gt;Пример&lt;/comment&gt;",
	},
	{
		filename: "notes.md",
		content: "---\r\ntitle: Вложение\r\n---\r\n## Из вложения\r\n\r\n**текст**",
		fromLine: 4,
		toLine: 6,
		stored: "## Из вложения\n\n**текст**",
	},
])(
	"copies lines from $filename after read_document tracks its revision",
	async ({ filename, content, fromLine, toLine, stored }) => {
		jest.spyOn(app.agentManager.attachments, "read").mockResolvedValue({
			filename,
			bytes: new TextEncoder().encode(content),
		});
		try {
			const { handle } = handles.attach({
				originalFilename: filename,
				storagePath: filename,
				size: content.length,
				mime: "text/plain",
			});
			const attachmentItemPath = AgentFileHandler.address(handle);
			const result = await runReadDocument(tool({ attachmentItemPath, fromLine, toLine }));
			expect(result).toMatchObject({
				ok: true,
				data: { fromLine, toLine, firstBodyLine: fromLine, totalLines: toLine },
			});
			expect(result.data).not.toHaveProperty("revision");
			const document = result.data as { firstBodyLine: number; totalLines: number };
			const marker = markerFor(attachmentItemPath, document.firstBodyLine, document.totalLines);
			const destination = {
				catalogName: "target",
				itemPath: filename === "notes.txt" ? "empty-text" : "empty-markdown",
			};
			const to = await read(destination);
			const written = await runWriteCatalogItem(
				tool({ ...destination, content: `${to.content.trimEnd()}\n\n${marker}` }),
			);
			expect(written.ok ? null : written.error).toBeNull();
			expect(await readFile(join(root, "target", `${destination.itemPath}.md`), "utf8")).toContain(stored);
			const replacement = await runReplaceCatalogItem(
				tool({ ...edited, oldContent: `Место для ${filename}`, newContent: marker, replaceAll: false }),
			);
			expect(replacement).toMatchObject({ ok: true });
			expect(await readFile(join(root, "target", "edited.md"), "utf8")).toContain(stored);
		} finally {
			jest.mocked(app.agentManager.attachments.read).mockRestore();
		}
	},
);

test("copies inside the same article at the end using the tracked revision", async () => {
	const article = await read(source);
	const marker = markerFor("source/source", article.firstBodyLine);
	const result = await runWriteCatalogItem(tool({ ...source, content: `${article.content.trimEnd()}\n\n${marker}` }));
	const updated = await read(source);
	expect(result).toMatchObject({ ok: true });
	const previousBody = article.content
		.split("\n")
		.slice(article.firstBodyLine - 1)
		.join("\n");
	const updatedBody = updated.content
		.split("\n")
		.slice(updated.firstBodyLine - 1)
		.join("\n");
	expect(updatedBody).toBe(`${previousBody}\n\nПервый абзац`);
});

test.each(["write", "replace"])("%s leaves resources unchanged if the editor starts saving", async (method) => {
	const from = await read(source);
	const imageLine = from.content.split("\n").findIndex((line) => line.includes("![Иконка]")) + 1;
	const result = await copy(imageLine, imageLine);
	expect(result).toMatchObject({
		ok: true,
		data: {
			copiedFiles: [
				{ from: expect.stringMatching(/@resources\/r\d+/), to: expect.stringMatching(/@resources\/r\d+/) },
			],
		},
	});
	const body = await readFile(join(root, "target", "target.md"), "utf8");
	const { content } = await read(target);
	const files = (await readdir(join(root, "target"))).sort();
	expect(body).toMatch(/!\[Иконка\]\(\.\/[^)]+\.svg\)/);

	const catalog = await app.wm.current().getCatalog(target.catalogName, context);
	const article = catalog.findItemByItemPath<Article>(catalog.getItemRefPath(new Path("target.md")));
	const editorBody = `${await article.getContent()}\n\nТекст из редактора`;
	let editorWrite: Promise<void> | undefined;
	const subscription = article.events.on("item-pre-save", () => {
		if (editorWrite) return;
		const release = beginArticleWrite(catalog.name, article.ref.path.value);
		editorWrite = article.updateContent(editorBody).finally(release);
	});
	try {
		const marker = markerFor("source/source", imageLine);
		const diagram = "<mermaid>\ngraph TD\nA-->B\n</mermaid>";
		const renamed = content.trimEnd().replace("title: Цель", "title: Другой заголовок");
		const copying =
			method === "write"
				? runWriteCatalogItem(tool({ ...target, content: `${renamed}\n\n${marker}\n\n${diagram}` }))
				: runReplaceCatalogItem(
						tool({
							...target,
							oldContent: "После",
							newContent: `После\n\n${marker}\n\n${diagram}`,
							replaceAll: false,
						}),
					);
		await expect(copying).resolves.toMatchObject({
			ok: false,
			error: expect.stringContaining("Target changed"),
		});
		expect(editorWrite).toBeDefined();
		await editorWrite;
		expect(await readFile(join(root, "target", "target.md"), "utf8")).toBe(
			`${body.trimEnd()}\n\nТекст из редактора\n`,
		);
		expect((await readdir(join(root, "target"))).sort()).toEqual(files);
	} finally {
		article.events.off(subscription);
	}
});

test("expands several copy links among authored text and transfers referenced files", async () => {
	const from = await read(source);
	const imageLine = from.content.split("\n").findIndex((line) => line.includes("![Иконка]")) + 1;
	const address = "@copy/source/source";
	const paragraph = `[Абзац](${address}#L${from.firstBodyLine}-L${from.firstBodyLine})`;
	const image = `[Иконка](${address}#L${imageLine}-L${imageLine})`;
	const content = file("Новая статья", `Вступление\n\n${paragraph}\n\nМесто замены\n\n${image}\n\nКонец`);

	await expect(runWriteCatalogItem(tool({ ...composed, content }))).resolves.toMatchObject({
		ok: true,
		data: { copiedFiles: expect.any(Array) },
	});

	const stored = await readFile(join(root, "target", "composed.md"), "utf8");
	expect(stored).toContain("Вступление\n\nПервый абзац\n\nМесто замены");
	expect(stored).toMatch(/!\[Иконка\]\(\.\/[^)]+\.svg\)/);
	expect(stored).not.toContain("@copy/");
});

test("expands a copy link in the heading section of a tab and keeps the indentation", async () => {
	const from = await read(source);
	const address = { catalogName: "target", itemPath: "tabs" };
	const headingId = "section";
	const readSection = await runReadCatalogItem(tool({ ...address, headingId }));
	expect(readSection).toMatchObject({ ok: true });
	const { content } = readSection.data as { content: string };
	const marker = markerFor("source/source", from.firstBodyLine, from.firstBodyLine + 5);

	await expect(
		runWriteCatalogItem(tool({ ...address, headingId, content: content.replace("Old text", marker) })),
	).resolves.toMatchObject({ ok: true });
	const stored = await readFile(join(root, "target", "tabs.md"), "utf8");
	expect(stored).toContain(
		"    ## Section\n\n    Первый абзац\n\n    ```text\n    [пример](./code.txt)\n    ```\n  </tab>",
	);
	expect(stored).not.toContain("@copy/");
});

test("saves new Mermaid diagrams at distinct paths when the write also expands a copy link", async () => {
	const from = await read(source);
	const address = { catalogName: "target", itemPath: "diagrams" };
	const first = "graph TD\nA-->B";
	const second = "graph TD\nC-->D";
	const marker = markerFor("source/source", from.firstBodyLine);
	const content = file(
		"Диаграммы",
		`${marker}\n\n<mermaid>\n${first}\n</mermaid>\n\n<mermaid>\n${second}\n</mermaid>`,
	);

	await expect(runWriteCatalogItem(tool({ ...address, content }))).resolves.toMatchObject({ ok: true });
	const stored = await readFile(join(root, "target", "diagrams.md"), "utf8");
	const paths = Array.from(stored.matchAll(/<mermaid path="([^"]+)"/g), (match) => match[1]!);
	expect(paths).toHaveLength(2);
	expect(await Promise.all(paths.map((path) => readFile(join(root, "target", path), "utf8")))).toEqual([
		first,
		second,
	]);
});

test("expands copy links only in the replacement and validates tracked revisions and block placement", async () => {
	const from = await read(source);
	const before = await read(edited);
	const line = from.firstBodyLine;
	const marker = `[Абзац](@copy/source/source#L${line}-L${line})`;
	const replace = (newContent: string) =>
		runReplaceCatalogItem(tool({ ...edited, oldContent: "Место замены", newContent, replaceAll: false }));

	const sourceCatalog = await app.wm.current().getCatalog(source.catalogName, context);
	const sourceArticle = sourceCatalog.findItemByItemPath<Article>(
		sourceCatalog.getItemRefPath(new Path("source.md")),
	);
	const originalSourceBody = await sourceArticle.getContent();
	await sourceArticle.updateContent(`${originalSourceBody}\n\nИзменение источника`);
	try {
		await expect(replace(marker)).resolves.toMatchObject({
			ok: false,
			error: expect.stringContaining("Source changed"),
		});
	} finally {
		await sourceArticle.updateContent(originalSourceBody);
	}

	await expect(replace(`В строке ${marker}`)).resolves.toMatchObject({
		ok: false,
		error: expect.stringContaining("own line"),
	});

	const targetCatalog = await app.wm.current().getCatalog(edited.catalogName, context);
	const editedArticle = targetCatalog.findItemByItemPath<Article>(
		targetCatalog.getItemRefPath(new Path("edited.md")),
	);
	const originalEditedBody = await editedArticle.getContent();
	await editedArticle.updateContent(`${originalEditedBody}\n\nИзменение цели`);
	try {
		await expect(replace(marker)).resolves.toMatchObject({
			ok: false,
			error: expect.stringContaining("Target changed"),
		});
	} finally {
		await editedArticle.updateContent(originalEditedBody);
	}
	expect((await read(edited)).content).toBe(before.content);

	await expect(replace(`Новый текст\n\n${marker}\n\n~~~md\n${marker}\n~~~`)).resolves.toMatchObject({
		ok: true,
		data: { replacedCount: 1 },
	});
	const stored = await readFile(join(root, "target", "edited.md"), "utf8");
	expect(stored).toContain(`Новый текст\n\nПервый абзац\n\n~~~md\n${marker}\n~~~`);
});

test("catalog-wide replace with @copy ignores stale revisions of unrelated articles", async () => {
	const from = await read(source);
	const line = from.firstBodyLine;
	const marker = markerFor("source/source", line, line);

	const targetCatalog = await app.wm.current().getCatalog(target.catalogName, context);
	const unrelatedArticle = targetCatalog.findItemByItemPath<Article>(
		targetCatalog.getItemRefPath(new Path("target.md")),
	);
	const editedArticle = targetCatalog.findItemByItemPath<Article>(
		targetCatalog.getItemRefPath(new Path("edited.md")),
	);
	const originalUnrelatedBody = await unrelatedArticle.getContent();
	const originalEditedBody = await editedArticle.getContent();
	await editedArticle.updateContent(`${originalEditedBody}\n\nМесто для массовой замены`);
	await read(target);
	await read(edited);
	await unrelatedArticle.updateContent(`${originalUnrelatedBody}\n\nПравка в несвязанной статье`);
	try {
		const result = await runReplaceCatalogItem(
			tool({
				catalogName: target.catalogName,
				oldContent: "Место для массовой замены",
				newContent: marker,
				replaceAll: false,
			}),
		);
		expect(result).toMatchObject({ ok: true, data: { replacedCount: 1 } });
		const stored = await readFile(join(root, "target", "edited.md"), "utf8");
		expect(stored).toContain("Первый абзац");
		expect(stored).not.toContain("Место для массовой замены");
	} finally {
		await unrelatedArticle.updateContent(originalUnrelatedBody);
		await editedArticle.updateContent(originalEditedBody);
	}
});
