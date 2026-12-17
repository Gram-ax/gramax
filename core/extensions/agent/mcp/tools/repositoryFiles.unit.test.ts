import Path from "@core/FileProvider/Path/Path";
import { MCP_PROMPT_MAP } from "../../prompts/mcpPromptMap";
import { AgentFileHandler } from "../parser/agentFileHandler";
import type { ToolExecutionContext } from "../tool";
import { runGetFilesNavigation } from "./getFilesNavigation";
import { runReadFile } from "./readFile";
import { runSearchFiles } from "./searchFiles";

const SCREENSHOT = "Снимок экрана 2026-10-02 в 2.50.20 PM.png";

const FILES: Record<string, string> = {
	"docs/.doc-root.yaml": "title: Docs",
	"docs/_index.md": "",
	"docs/guides/_index.md": "",
	"docs/guides/setup.md": `Схема входа: ![](<./${SCREENSHOT}>)\nдругая строка`,
	[`docs/guides/${SCREENSHOT}`]: "png",
	"docs/guides/flow.mermaid": "graph TD; схема",
};
const ITEMS = ["docs/_index.md", "docs/guides/_index.md", "docs/guides/setup.md"];

const isFolder = (path: Path) =>
	!FILES[path.value] && Object.keys(FILES).some((file) => file.startsWith(`${path.value}/`));

const itemsOf = (folder: Path) => {
	const names = new Set(
		Object.keys(FILES)
			.filter((file) => file.startsWith(`${folder.value}/`))
			.map((file) => file.slice(folder.value.length + 1).split("/")[0]),
	);
	return [...names].map((name) => {
		const path = folder.join(new Path(name));
		const type = isFolder(path) ? "dir" : "file";
		return { name, path, type, isDirectory: () => type === "dir" };
	});
};

const fileProvider = {
	exists: async (path: Path) => !!FILES[path.value] || isFolder(path),
	isFolder: async (path: Path) => isFolder(path),
	getItems: async (folder: Path) => itemsOf(folder),
	read: async (path: Path) => FILES[path.value],
	readAsBinary: async (path: Path) => Buffer.from(FILES[path.value]),
};

const catalog = {
	name: "docs",
	basePath: new Path("docs"),
	getRepositoryRelativePath: (path: Path) => new Path("docs").subDirectory(path),
	toCatalogRelativePath: (path: Path) => new Path("docs").subDirectory(path),
	getItemRefPath: (path: Path) => new Path("docs").join(path),
	findItemByItemPath: (path: Path) => (ITEMS.includes(path.value) ? { ref: { path } } : null),
	getRootCategoryPath: () => new Path("docs"),
	getRootCategory: () => ({ ref: { path: new Path("docs/_index.md") } }),
	customProviders: {
		agentResourcesProvider: { getSkillArticleByPath: async () => null },
		fragmentProvider: { findArticleByPath: () => undefined },
	},
};

const createContext = (input: unknown, fileHandles = new AgentFileHandler()) =>
	({
		input,
		app: {
			wm: {
				current: () => ({
					getCatalog: async () => ({ ...catalog, deref: catalog }),
					getContextlessCatalog: async () => catalog,
					getFileProvider: () => fileProvider,
				}),
			},
			agentManager: { sessions: { fileHandles: () => fileHandles } },
		},
		ctx: {},
		sessionId: "s1",
	}) as unknown as ToolExecutionContext;

const SCREENSHOT_RESOURCE = {
	kind: "resource",
	catalogName: "docs",
	articleItemPath: "guides/",
	resourceName: SCREENSHOT,
};

describe("files of articles in repository tools", () => {
	test("navigation gives a file of an article a number and its name, articles and service files none", async () => {
		const handles = new AgentFileHandler();
		const guides = await runGetFilesNavigation(createContext({ catalogName: "docs", dirPath: "guides" }, handles));
		expect(guides).toMatchObject({
			ok: true,
			data: {
				tree: {
					children: [
						{ path: "guides/_index.md", type: "file" },
						{ path: "guides/flow.mermaid", itemPath: "@resources/r1", originalFilename: "flow.mermaid" },
						{ path: "guides/setup.md", type: "file" },
						{ path: `guides/${SCREENSHOT}`, itemPath: "@resources/r2", originalFilename: SCREENSHOT },
					],
				},
			},
		});
		expect(handles.resolve("@resources/r2")).toEqual(SCREENSHOT_RESOURCE);

		const root = await runGetFilesNavigation(createContext({ catalogName: "docs" }));
		const children = (root as { data: { tree: { children: { path: string; itemPath?: string }[] } } }).data.tree
			.children;
		expect(children.find(({ path }) => path === ".doc-root.yaml")).toEqual({
			path: ".doc-root.yaml",
			type: "file",
		});
	});

	test("read_file sends a file of an article to read_document by its number", async () => {
		const result = await runReadFile(createContext({ catalogName: "docs", filePath: "guides/flow.mermaid" }));
		expect(result).toEqual({ ok: false, error: `${MCP_PROMPT_MAP.readFile.resource} @resources/r1` });
	});

	test("read_file still reads sources of articles and service files", async () => {
		expect(await runReadFile(createContext({ catalogName: "docs", filePath: ".doc-root.yaml" }))).toMatchObject({
			ok: true,
			data: { content: "title: Docs" },
		});
	});

	test("search_files keeps source lines as they are and names their files by number", async () => {
		const handles = new AgentFileHandler();
		const result = await runSearchFiles(createContext({ catalogName: "docs", query: "схема" }, handles));
		const hits = (result as { data: { hits: Record<string, unknown>[] } }).data.hits;
		expect(hits).toContainEqual({
			catalogName: "docs",
			filePath: "guides/setup.md",
			matches: [{ line: 1, text: `Схема входа: ![](<./${SCREENSHOT}>)` }],
			files: [{ itemPath: expect.stringMatching(/^@resources\/r\d+$/), originalFilename: SCREENSHOT }],
		});
		expect(hits).toContainEqual(
			expect.objectContaining({
				filePath: "guides/flow.mermaid",
				itemPath: expect.stringMatching(/^@resources\/r\d+$/),
				originalFilename: "flow.mermaid",
			}),
		);
	});
});
