import Path from "@core/FileProvider/Path/Path";
import { ItemType } from "@core/FileStructue/Item/ItemType";
import { Syntax } from "@ext/markdown/core/edit/logic/Formatter/Formatters/typeFormats/model/Syntax";
import { MCP_PROMPT_MAP } from "../../../prompts/mcpPromptMap";
import { AgentFileHandler, type ResourceRef } from "../agentFileHandler";
import type { ArticleAdapterContext } from "./adapter";
import { LinkAdapter } from "./linkAdapter";

const DOCS_ITEMS = [
	"docs/intro.md",
	"docs/guides/_index.md",
	"docs/guides/setup.md",
	"docs/guides/api-doc.md",
	"docs/guides/first steps.md",
	"docs/guides/Итоги | Q3.md",
];
const table = (...rows: string[]) => ["| Отчёт | Квартал |", "|---|---|", ...rows].join("\n");

const OTHER_ITEMS = ["other/handbook.md"];

const TOOLS_ITEMS = [".workspace/tools/fragments/a.md", ".workspace/tools/fragments/_index.md"];

const SKILL_PATH = "docs/.gramax/agent/skills/s1.md";
const SKILLS = [{ ref: { path: new Path(SKILL_PATH) }, props: { title: "tables" } }];

const REPORT = "Отчёт за май — итоговый (финал).txt".normalize("NFD");
const PLAN = "План работ 2026–2027 [черновик].pdf";
const SCREENSHOT = "Снимок экрана 2026-10-02 в 2.50.20\u202fPM.png";

const FILES = [
	"docs/guides/EPIC.pdf",
	"docs/guides/Стандартная запись 4.mp3",
	`docs/guides/${REPORT}`,
	`docs/guides/${PLAN}`,
	`docs/guides/${SCREENSHOT}`,
	"docs/guides/imgs/1.png",
	"docs/intro.webp",
	"docs/Снимок экрана.png",
	"docs/.gramax/agent/skills/scheme.png",
	".workspace/tools/fragments/EPIC.pdf",
	"docs/guides/a.svg",
	"docs/guides/api.yaml",
	"docs/guides/flow.mermaid",
	"docs/flow.mermaid",
	"docs:release-1.0/guides/EPIC.pdf",
];

const ATTACHMENTS = [
	"foo.pdf",
	"Снимок (1) 2.50.20\u202fPM.png",
	"Йошкар-Ола — встреча #3 & 50% скидка.csv",
	"План работ 2026–2027 [черновик].md",
];
const attachmentPath = (name: string) => `sessions/session/attachments/${ATTACHMENTS.indexOf(name)}/${name}`;

const resource = (articleItemPath: string, resourceName: string): ResourceRef => ({
	kind: "resource",
	catalogName: "docs",
	articleItemPath,
	resourceName,
});
const own = (name: string) => resource("guides/setup", name);

const savedResources: { src: string; keepFormat: string }[] = [];
const readResources: string[] = [];
const IMAGE_BYTES = Buffer.from("image bytes");
const LFS_POINTER = Buffer.from(
	`version https://git-lfs.github.com/spec/v1\noid sha256:${"a".repeat(64)}\nsize 1024\n`,
);
let resourceBytes = IMAGE_BYTES;

const createSkillProvider = (folder: string) => ({
	getSkillArticleByPath: async (path: Path) =>
		SKILLS.find((skill) => skill.ref.path.value === path.value && path.value.startsWith(`${folder}/`)) ?? null,
	getSkillArticleByItemPath: async (itemPath: string) =>
		folder === "docs" ? (SKILLS.find((skill) => itemPath === `@skills/${skill.props.title}`) ?? null) : null,
});

const createCatalog = (name: string, itemPaths: string[], syntax?: Syntax, folder = name) => ({
	name,
	basePath: new Path(folder),
	props: { syntax },
	findItemByItemPath: (itemPath: Path) =>
		itemPaths.includes(itemPath.value) ? { ref: { path: new Path(itemPath.value) }, getTitle: () => "" } : null,
	getRootCategoryRef: () => ({ path: new Path(`${folder}/doc-root.yml`) }),
	getRepositoryRelativePath: (ref: { path: Path }) => new Path(folder).subDirectory(ref.path),
	toCatalogRelativePath: (path: Path) => new Path(folder).subDirectory(path),
	getItemRefPath: (path: Path) => new Path(folder).join(path),
	getPathname: async (item: { ref: { path: Path } }) => `/-/-/-/-/${item.ref.path.value}`,
	customProviders: { agentResourcesProvider: createSkillProvider(folder) },
});

const VERSION = "docs:release-1.0";
const VERSION_ITEMS = [`${VERSION}/intro.md`, `${VERSION}/guides/_index.md`, `${VERSION}/guides/setup.md`];

const createCatalogs = (syntax?: Syntax) => ({
	docs: createCatalog("docs", DOCS_ITEMS, syntax),
	other: createCatalog("other", OTHER_ITEMS, syntax),
	"shared-kit": createCatalog("shared-kit", TOOLS_ITEMS, syntax, ".workspace/tools"),
	// A version is resolved by name (`on-catalog-resolve`), never by folder: the workspace does not hold it.
	[VERSION]: createCatalog(VERSION, VERSION_ITEMS, syntax),
});

const WORKSPACE_ENTRIES = ["docs", "other", "shared-kit"];

const createWorkspaceManager = (syntax?: Syntax) => {
	const catalogs: Record<string, ReturnType<typeof createCatalog>> = createCatalogs(syntax);
	const entries = WORKSPACE_ENTRIES.map((name) => catalogs[name]);
	return {
		current: () => ({
			getContextlessCatalog: async (name: string) => catalogs[name] ?? null,
			getBaseCatalogByPath: (path: Path) => entries.find((c) => c.toCatalogRelativePath(path)),
			getFileProvider: () => ({
				exists: async (path: Path) =>
					FILES.includes(path.value) || FILES.some((file) => file.startsWith(`${path.value}/`)),
				getItems: async (folder: Path) =>
					FILES.filter((file) => new Path(file).parentDirectoryPath.value === folder.value).map((file) => ({
						name: new Path(file).nameWithExtension,
						isDirectory: () => false,
					})),
			}),
		}),
	} as never;
};

const createContext = (
	storageBody: string,
	syntax?: Syntax,
	articlePath = "docs/guides/setup.md",
	catalogName = "docs",
): ArticleAdapterContext => {
	const catalog = createCatalogs(syntax)[catalogName];
	return {
		item: {
			type: ItemType.article,
			props: {},
			ref: { path: new Path(articlePath) },
			getContent: async () => storageBody,
		},
		catalog: { ...catalog, deref: catalog },
		app: {
			wm: createWorkspaceManager(syntax),
			agentManager: {
				attachments: {
					read: async (_sessionId: string, storagePath: string) => {
						const name = ATTACHMENTS.find((attachment) => attachmentPath(attachment) === storagePath);
						return name ? { filename: name, bytes: new Uint8Array([1]) } : null;
					},
				},
			},
		},
		ctx: {},
		commands: {
			article: {
				resource: {
					set: {
						params: (_ctx: unknown, query: { src: string; keepFormat: string }) => query,
						do: async (query: { src: string; keepFormat: string }) => {
							savedResources.push({ src: query.src, keepFormat: query.keepFormat });
							return { path: query.src };
						},
					},
					get: {
						params: (_ctx: unknown, query: { src: string }) => query,
						do: async (query: { src: string }) => {
							readResources.push(query.src);
							return { hashItem: { getContentAsBinary: async () => resourceBytes } };
						},
					},
				},
			},
		},
		sessionId: "session",
		fileHandles: createFileHandles(),
		copiedFiles: [],
		unreferencedFiles: [],
	} as never;
};

function createFileHandles(): AgentFileHandler {
	const handles = new AgentFileHandler();
	for (const name of ATTACHMENTS) {
		handles.attach({ originalFilename: name, storagePath: attachmentPath(name), size: 1, mime: "" });
	}
	return handles;
}

const handlesOf = (context: ArticleAdapterContext): AgentFileHandler => context.fileHandles as AgentFileHandler;

const linkAdapter = new LinkAdapter();

describe("LinkAdapter.expandToAgentView", () => {
	const expand = (source: string) => linkAdapter.expandToAgentView(source, createContext(source));
	const expandWithFiles = async (source: string) => {
		const context = createContext(source);
		const agentView = await linkAdapter.expandToAgentView(source, context);
		return { agentView, files: handlesOf(context).listIn(agentView) };
	};

	test("markdown without links is unchanged", async () => {
		expect(await expand("# Title\n\nplain text")).toBe("# Title\n\nplain text");
	});

	test("pipe inside a link in a table row stays escaped in the agent view", async () => {
		expect(await expand(table("| [Итоги \\| Q3](<./Итоги \\| Q3.md>) | 3 |"))).toBe(
			table("| [Итоги \\| Q3](<docs/guides/Итоги \\| Q3>) | 3 |"),
		);
	});

	test("relative link becomes catalogName/itemPath", async () => {
		expect(await expand("[Введение](./../intro)")).toBe("[Введение](docs/intro)");
	});

	test("link with extension resolves to the same item path", async () => {
		expect(await expand("[Введение](./../intro.md)")).toBe("[Введение](docs/intro)");
	});

	test("category link resolves through _index.md", async () => {
		expect(await expand("[Руководства](./)")).toBe("[Руководства](docs/guides/)");
	});

	test("cross catalog link resolves into the other catalog", async () => {
		expect(await expand("[Справочник](./../../other/handbook)")).toBe("[Справочник](other/handbook)");
	});

	test("anchor survives the transform", async () => {
		expect(await expand("[Шаг](./../intro#step-1)")).toBe("[Шаг](docs/intro#step-1)");
	});

	test("file next to the article is shown by number with its name beside it", async () => {
		expect(await expandWithFiles("[EPIC.pdf](./EPIC.pdf)")).toEqual({
			agentView: "[EPIC.pdf](@resources/r1)",
			files: [{ itemPath: "@resources/r1", originalFilename: "EPIC.pdf" }],
		});
	});

	test("file names the model cannot retype are shown by number only", async () => {
		const source = `[отчёт](<./${REPORT}>) [план](<./${PLAN}>) ![](<./${SCREENSHOT}>) [audio](<./Стандартная запись 4.mp3>)`;
		const { agentView, files } = await expandWithFiles(source);
		expect(agentView).toBe(
			"[отчёт](@resources/r1) [план](@resources/r2) ![](@resources/r3) [audio](@resources/r4)",
		);
		expect(files.map(({ originalFilename }) => originalFilename)).toEqual([
			REPORT,
			PLAN,
			SCREENSHOT,
			"Стандартная запись 4.mp3",
		]);
	});

	test("markdown link title is kept out of the href", async () => {
		expect(await expand('[Введение](./../intro "intro title")')).toBe('[Введение](docs/intro "intro title")');
	});

	test("unknown target is left untouched", async () => {
		expect(await expand("[Нет](./../missing)")).toBe("[Нет](./../missing)");
	});

	test("path starting with the letters api is not treated as an external link", async () => {
		expect(await expand("[a](./api-doc)")).toBe("[a](docs/guides/api-doc)");
	});

	test("external links of every kind are left untouched", async () => {
		const source = "[a](https://gramax.io/docs) [b](mailto:a@b.c) [c](#section) [d](?query=1) [e](/api/resource)";
		expect(await expand(source)).toBe(source);
	});

	test("image is shown by number and keeps its size", async () => {
		expect(await expand("![](./imgs/1.png){width=591px height=1280px}")).toBe(
			"![](@resources/r1){width=591px height=1280px}",
		);
	});

	test("image inside a gallery is shown by number", async () => {
		expect(await expand('<gallery scale="415px">\n  ![](./imgs/1.png)\n</gallery>')).toBe(
			'<gallery scale="415px">\n  ![](@resources/r1)\n</gallery>',
		);
	});

	test("file path in a tag attribute is shown by number", async () => {
		expect(await expand('<drawio path="./a.svg" title="Схема" />')).toBe(
			'<drawio path="@resources/r1" title="Схема" />',
		);
		expect(await expand('<openapi src="./api.yaml" />')).toBe('<openapi src="@resources/r1" />');
		expect(await expand('<image src="./imgs/1.png" crop="0,0,100,100" />')).toBe(
			'<image src="@resources/r1" crop="0,0,100,100" />',
		);
	});

	test("external path in a tag is left untouched", async () => {
		const source = '<video path="https://youtu.be/xyz" title="Демо" />';
		expect(await expand(source)).toBe(source);
	});

	test("mermaid path is shown by number like any other file", async () => {
		expect(await expand('<mermaid path="./flow.mermaid" width="1200px">\nA-->B\n</mermaid>')).toBe(
			'<mermaid path="@resources/r1" width="1200px">\nA-->B\n</mermaid>',
		);
	});

	test("missing file keeps its raw path so it reads as broken", async () => {
		const source = "![](./missing.png) ![](docs/intro@resources/gone.png)";
		expect(await expand(source)).toBe(source);
	});

	test("link to a skill file is not turned into a skill address", async () => {
		const source = "[Таблицы](./../.gramax/agent/skills/s1.md)";
		expect(await expand(source)).toBe(source);
	});

	test("file link in angle brackets without ./ is shown by number", async () => {
		expect(await expand("[EPIC.pdf](<EPIC.pdf>)")).toBe("[EPIC.pdf](@resources/r1)");
	});

	test("the same file linked twice gets one number", async () => {
		expect(await expand("[EPIC.pdf](./EPIC.pdf) [ещё](<EPIC.pdf>)")).toBe(
			"[EPIC.pdf](@resources/r1) [ещё](@resources/r1)",
		);
	});

	test("several links in one line are all transformed", async () => {
		expect(await expand("[a](./../intro) и [b](./api-doc)")).toBe("[a](docs/intro) и [b](docs/guides/api-doc)");
	});
});

describe("LinkAdapter.applyAgentViewToStorage", () => {
	const apply = (agentMarkdown: string, storageBody = "", syntax?: Syntax) =>
		new LinkAdapter().applyAgentViewToStorage(agentMarkdown, createContext(storageBody, syntax));

	const withNumbers = (storageBody = "") => {
		const context = createContext(storageBody);
		const number = (target: ResourceRef) => handlesOf(context).issue(target);
		const write = (agentMarkdown: string) => new LinkAdapter().applyAgentViewToStorage(agentMarkdown, context);
		return { context, number, write };
	};

	const unreferencedAfter = async (storage: string, toAgentMarkdown: (agentView: string) => string) => {
		const context = createContext(storage);
		const agentView = await new LinkAdapter().expandToAgentView(storage, context);
		await new LinkAdapter().applyAgentViewToStorage(toAgentMarkdown(agentView), context);
		return (context as unknown as { unreferencedFiles: unknown[] }).unreferencedFiles;
	};

	test("agent format becomes a relative path to the file", async () => {
		expect(await apply("[Введение](docs/intro)")).toBe("[Введение](./../intro.md)");
	});

	test("the written form does not depend on the syntax of the catalog", async () => {
		expect(await apply("[Введение](docs/intro)", "", Syntax.github)).toBe(await apply("[Введение](docs/intro)"));
	});

	test("category keeps _index in the relative path", async () => {
		expect(await apply("[Руководства](docs/guides/)")).toBe("[Руководства](./_index.md)");
	});

	test("cross catalog link becomes a relative path too", async () => {
		expect(await apply("[Справочник](other/handbook)")).toBe("[Справочник](./../../other/handbook.md)");
	});

	test("anchor survives the transform", async () => {
		expect(await apply("[Шаг](docs/intro#step-1)")).toBe("[Шаг](./../intro.md#step-1)");
	});

	test("original spelling of untouched links is restored", async () => {
		const storage = "[Введение](./../intro.md)";
		expect(await apply("[Введение](docs/intro) и [Шаг](docs/intro)", storage)).toBe(
			"[Введение](./../intro.md) и [Шаг](./../intro.md)",
		);
	});

	test("link to a missing article fails the write", async () => {
		await expect(apply("[Скоро](docs/guides/upcoming)")).rejects.toThrow(
			`docs/guides/upcoming: ${MCP_PROMPT_MAP.linkTarget.noItem}`,
		);
	});

	test("link to a missing category fails the write", async () => {
		await expect(apply("[Скоро](docs/guides/upcoming/)")).rejects.toThrow(
			`docs/guides/upcoming/: ${MCP_PROMPT_MAP.linkTarget.noItem}`,
		);
	});

	test("link whose path differs from the article by one Cyrillic letter fails the write", async () => {
		await expect(apply("[Настройка](docs/guidеs/setup)")).rejects.toThrow(
			`docs/guidеs/setup: ${MCP_PROMPT_MAP.linkTarget.noItem}`,
		);
	});

	test("link to an unknown catalog fails the write", async () => {
		await expect(apply("[Чужое](nowhere/article)")).rejects.toThrow(
			`nowhere/article: ${MCP_PROMPT_MAP.linkTarget.noCatalog}`,
		);
	});

	test("untouched link to a missing article keeps its raw path", async () => {
		const storage = "[Скоро](./upcoming.md)";
		expect(await apply(storage, storage)).toBe(storage);
	});

	test("a number of a file of this article becomes a relative path with the exact real name", async () => {
		const { number, write } = withNumbers();
		expect(await write(`[EPIC.pdf](${number(own("EPIC.pdf"))})`)).toBe("[EPIC.pdf](./EPIC.pdf)");
		expect(await write(`[audio](${number(own("Стандартная запись 4.mp3"))})`)).toBe(
			"[audio](<./Стандартная запись 4.mp3>)",
		);
		expect(await write(`[отчёт](${number(own(REPORT))})`)).toBe(`[отчёт](<./${REPORT}>)`);
	});

	test("markdown link title survives apply", async () => {
		expect(await apply('[Введение](docs/intro "intro title")')).toBe('[Введение](./../intro.md "intro title")');
	});

	test("a relative link to a missing file is left untouched", async () => {
		const source = "[Нет](./../missing)";
		expect(await apply(source)).toBe(source);
	});

	test("external links are left untouched", async () => {
		const source = "[a](https://gramax.io) [b](mailto:a@b.c) [c](#section)";
		expect(await apply(source)).toBe(source);
	});

	test("a file addressed by name fails the write and points to the numbers", async () => {
		await expect(apply("[EPIC.pdf](docs/guides/setup@resources/EPIC.pdf)")).rejects.toThrow(
			MCP_PROMPT_MAP.fileAddress.byName,
		);
		await expect(apply("[foo.pdf](@attachments/foo.pdf)")).rejects.toThrow(MCP_PROMPT_MAP.fileAddress.byName);
	});

	test("a raw path to a file fails the write instead of becoming a link to a missing article", async () => {
		await expect(apply("[план](docs/guides/EPIC.pdf)")).rejects.toThrow(
			`docs/guides/EPIC.pdf: ${MCP_PROMPT_MAP.fileAddress.rawPath}`,
		);
		await expect(apply("[план](./EPIC.pdf)")).rejects.toThrow(MCP_PROMPT_MAP.fileAddress.rawPath);
	});

	test("a number of a file of another article is copied and the copy gets its own number", async () => {
		const { context, number, write } = withNumbers();
		const intro = number(resource("intro", "intro.webp"));
		expect(await write(`![](${intro}){width=591px height=1280px}`)).toBe(
			"![](./intro.webp){width=591px height=1280px}",
		);
		expect(context.copiedFiles).toEqual([{ from: intro, to: "@resources/r2" }]);
		expect(handlesOf(context).resolve("@resources/r2")).toEqual(own("intro.webp"));
	});

	test("a file of another article in a tag attribute is copied too", async () => {
		const { number, write } = withNumbers();
		expect(await write(`<image src="${number(resource("intro", "intro.webp"))}" />`)).toBe(
			'<image src="./intro.webp" />',
		);
	});

	test("a file referenced twice is copied once", async () => {
		const { context, number, write } = withNumbers();
		const intro = number(resource("intro", "intro.webp"));
		expect(await write(`![](${intro}) [pic](${intro})`)).toBe("![](./intro.webp) [pic](./intro.webp)");
		expect(context.copiedFiles).toHaveLength(1);
	});

	test("file dropped from the text is marked for removal", async () => {
		expect(
			await unreferencedAfter(
				"![](./imgs/1.png) [EPIC.pdf](./EPIC.pdf) [Введение](./../intro.md)",
				() => "[EPIC.pdf](@resources/r2)",
			),
		).toEqual([{ agentHref: "@resources/r1", storageHref: "./imgs/1.png" }]);
	});

	test("file still referenced in another form or place is kept", async () => {
		expect(
			await unreferencedAfter(
				'![](./imgs/1.png)\n\n<drawio path="./a.svg" />',
				() => 'Текст\n\n<image src="@resources/r1" />\n\n<drawio path="@resources/r2" />',
			),
		).toEqual([]);
	});

	test("dropped article link is not a file", async () => {
		expect(await unreferencedAfter("[Введение](./../intro.md)", () => "Текст")).toEqual([]);
	});

	test("mermaid of another article is copied next to this article", async () => {
		const { context, number, write } = withNumbers();
		const flow = number(resource("intro", "flow.mermaid"));
		expect(await write(`<mermaid path="${flow}">\nA-->B\n</mermaid>`)).toBe(
			'<mermaid path="./flow.mermaid">\nA-->B\n</mermaid>',
		);
		expect(context.copiedFiles).toEqual([{ from: flow, to: "@resources/r2" }]);
	});

	test("a number of a file deleted since it was read fails the write instead of linking nowhere", async () => {
		const { number, write } = withNumbers();
		const deleted = number(own("deleted.mermaid"));
		await expect(write(`<mermaid path="${deleted}" />`)).rejects.toThrow(
			`${deleted}: ${MCP_PROMPT_MAP.fileAddress.missing}`,
		);
	});

	test("an unknown number fails the write", async () => {
		await expect(apply("![](@resources/r9)")).rejects.toThrow(
			`@resources/r9: ${MCP_PROMPT_MAP.fileAddress.unknown}`,
		);
	});

	test("a number under the other prefix fails the write and names the right address", async () => {
		await expect(apply("![](@resources/a1)")).rejects.toThrow("@attachments/a1");
	});

	test("untouched broken link keeps its raw path", async () => {
		const storage = "![](docs/intro@resources/gone.png) ![](./missing.png)";
		expect(await apply(storage, storage)).toBe(storage);
	});

	test("mermaid file stays while the diagram is in the text and goes with it", async () => {
		const storage = '<mermaid path="./flow.mermaid" />';
		expect(await unreferencedAfter(storage, () => '<mermaid path="@resources/r1">\nA\n</mermaid>')).toEqual([]);
		expect(await unreferencedAfter(storage, () => "Текст")).toEqual([
			{ agentHref: "@resources/r1", storageHref: "./flow.mermaid" },
		]);
	});

	test("missing file dropped from the text is not reported as removed", async () => {
		expect(await unreferencedAfter("![](./missing.png)", () => "Текст")).toEqual([]);
	});

	test("a copy keeps the file as it is, an attachment is saved like an upload", async () => {
		savedResources.length = 0;
		const { number, write } = withNumbers();
		await write(`![](${number(resource("intro", "intro.webp"))}) [foo.pdf](@attachments/a1)`);
		expect(savedResources).toEqual([
			{ src: "./intro.webp", keepFormat: "true" },
			{ src: "./foo.pdf", keepFormat: "false" },
		]);
	});

	test("a copy reads the file under its exact name", async () => {
		readResources.length = 0;
		const { number, write } = withNumbers();
		expect(await write(`![](${number(resource("", "Снимок экрана.png"))})`)).toBe("![](<./Снимок экрана.png>)");
		expect(readResources).toEqual(["./Снимок экрана.png"]);
	});

	test("an attachment is addressed by number and saved under its real name", async () => {
		const { context, write } = withNumbers();
		expect(await write("![](@attachments/a2)")).toBe("![](<./Снимок (1) 2.50.20 PM.png>)");
		expect(context.copiedFiles).toEqual([{ from: "@attachments/a2", to: "@resources/r1" }]);
		expect(handlesOf(context).resolve("@resources/r1")).toEqual(own("Снимок (1) 2.50.20 PM.png"));
	});

	test("an attachment named with # is saved under a name a Gramax link can hold", async () => {
		expect(await apply("[встреча](@attachments/a3)")).toBe(
			"[встреча](<./Йошкар-Ола — встреча _3 & 50% скидка.csv>)",
		);
	});

	test("a markdown attachment is not saved as a file of the article", async () => {
		await expect(apply("[план](@attachments/a4)")).rejects.toThrow("любой .md — это статья");
	});

	test("a file still in Git LFS fails the copy instead of copying the pointer", async () => {
		resourceBytes = LFS_POINTER;
		try {
			const { number, write } = withNumbers();
			await expect(write(`![](${number(resource("intro", "intro.webp"))})`)).rejects.toThrow("Git LFS");
		} finally {
			resourceBytes = IMAGE_BYTES;
		}
	});

	test("file of this article is not copied", async () => {
		const { context, number, write } = withNumbers();
		expect(await write(`![](${number(own("imgs/1.png"))})`)).toBe("![](./imgs/1.png)");
		expect(context.copiedFiles).toEqual([]);
	});

	test("percent-encoded address is stored as the Gramax link with spaces", async () => {
		expect(await apply("[Первые шаги](docs/guides/first%20steps)")).toBe("[Первые шаги](<./first steps.md>)");
	});

	test("pipe inside a link in a table row is escaped so the row keeps its cells", async () => {
		expect(await apply(table("| [Итоги | Q3](<docs/guides/Итоги | Q3>) | 3 |"))).toBe(
			table("| [Итоги \\| Q3](<./Итоги \\| Q3.md>) | 3 |"),
		);
	});

	test("pipe the agent already escaped in a table link is not escaped twice", async () => {
		expect(await apply(table("| [Итоги \\| Q3](<docs/guides/Итоги \\| Q3>) | 3 |"))).toBe(
			table("| [Итоги \\| Q3](<./Итоги \\| Q3.md>) | 3 |"),
		);
	});

	test("external link in a table row gets its pipe escaped too", async () => {
		expect(await apply(table("| [a | b](https://example.com/a|b) | 3 |"))).toBe(
			table("| [a \\| b](https://example.com/a\\|b) | 3 |"),
		);
	});

	test("pipe inside a link in a code block that looks like a table row is left as written", async () => {
		const source = ["```md", table("| [a | b](https://example.com/a|b) | 3 |"), "```"].join("\n");
		expect(await apply(source)).toBe(source);
	});

	test("pipe inside a link outside a table is left as written", async () => {
		expect(await apply("[Итоги | Q3](<docs/guides/Итоги | Q3>)")).toBe("[Итоги | Q3](<./Итоги | Q3.md>)");
	});

	test("skill address in a document fails the write", async () => {
		await expect(apply("[Таблицы](docs/@skills/tables)")).rejects.toThrow("docs/@skills/tables");
	});

	test("chat attachment is saved next to the article once", async () => {
		const { context, write } = withNumbers();
		expect(await write("[foo.pdf](@attachments/a1) ![](@attachments/a1)")).toBe(
			"[foo.pdf](./foo.pdf) ![](./foo.pdf)",
		);
		expect(context.copiedFiles).toEqual([{ from: "@attachments/a1", to: "@resources/r1" }]);
	});

	test("unresolved agent aliases fail the write", async () => {
		await expect(apply("[Таблицы](docs/@skills/missing)")).rejects.toThrow("docs/@skills/missing");
		await expect(apply("[Таблицы](@system/@skills/tables)")).rejects.toThrow("@system/@skills/tables");
		await expect(apply("[bar.pdf](@attachments/a9)")).rejects.toThrow("@attachments/a9");
		await expect(apply("[Ключи и пароли](@settings/keys-passwords)")).rejects.toThrow("@settings/keys-passwords");
	});
});

describe("LinkAdapter round trip", () => {
	const roundTrip = async (storage: string, syntax?: Syntax) => {
		const adapter = new LinkAdapter();
		const context = createContext(storage, syntax);
		const agentView = await adapter.expandToAgentView(storage, context);
		return { agentView, storage: await adapter.applyAgentViewToStorage(agentView, context) };
	};

	test("spelling of untouched links survives the round trip", async () => {
		const source = "[Введение](./../intro.md)\n\n[Настройка](./setup)";
		const result = await roundTrip(source);
		expect(result.storage).toBe(source);
	});

	test("files, images and external links survive the round trip", async () => {
		const source = "[EPIC.pdf](./EPIC.pdf) ![](./imgs/1.png) [gramax](https://gramax.io)";
		const result = await roundTrip(source);
		expect(result.agentView).toBe("[EPIC.pdf](@resources/r1) ![](@resources/r2) [gramax](https://gramax.io)");
		expect(result.storage).toBe(source);
	});

	test("escaped pipe in a table link survives the round trip", async () => {
		const source = table("| [Итоги \\| Q3](<./Итоги \\| Q3.md>) | 3 |");
		expect((await roundTrip(source)).storage).toBe(source);
	});

	test("tag paths and raw links to skill files survive the round trip", async () => {
		const source = '<drawio path="./a.svg" />\n\n[Таблицы](./../.gramax/agent/skills/s1.md)';
		expect((await roundTrip(source)).storage).toBe(source);
	});

	test("names the model cannot retype keep their exact bytes through the round trip", async () => {
		const source = `[отчёт](<./${REPORT}>) [план](<./${PLAN}>) ![](<./${SCREENSHOT}>) [audio](<./Стандартная запись 4.mp3>)`;
		expect((await roundTrip(source)).storage).toBe(source);
	});
});

describe("LinkAdapter.toChat", () => {
	const toChat = (markdown: string) => LinkAdapter.toChat(markdown, createWorkspaceManager());

	test("agent format becomes a route path", async () => {
		expect(await toChat("[Введение](docs/intro)")).toBe("[Введение](/-/-/-/-/docs/intro.md)");
	});

	test("cross catalog agent format becomes a route path", async () => {
		expect(await toChat("[Справочник](other/handbook)")).toBe("[Справочник](/-/-/-/-/other/handbook.md)");
	});

	test("anchor survives the transform", async () => {
		expect(await toChat("[Шаг](docs/intro#step-1)")).toBe("[Шаг](/-/-/-/-/docs/intro.md#step-1)");
	});

	test("empty text is returned as is", async () => {
		expect(await toChat("")).toBe("");
	});

	test("unknown target is wrapped for chat markdown", async () => {
		expect(await toChat("[Нет](docs/missing)")).toBe("[Нет](docs/missing)");
	});

	test("file link is wrapped for chat markdown", async () => {
		expect(await toChat("[EPIC.pdf](docs/guides/setup@resources/EPIC.pdf)")).toBe(
			"[EPIC.pdf](docs/guides/setup@resources/EPIC.pdf)",
		);
	});

	test("keys-and-passwords settings link keeps the agent format for chat", async () => {
		const source = "[Ключи и пароли](@settings/keys-passwords)";
		expect(await toChat(source)).toBe(source);
	});

	test("image and skill links keep the agent format for chat", async () => {
		const source = "![](docs/guides/setup@resources/imgs/1.png) [Таблицы](docs/@skills/tables)";
		expect(await toChat(source)).toBe(source);
	});

	test("percent-encoded skill address is decoded for chat", async () => {
		expect(await toChat("[Парсинг](docs/@skills/Парсинг%20соц%20сетей%20%7C%20Scrapecreators)")).toBe(
			"[Парсинг](<docs/@skills/Парсинг соц сетей | Scrapecreators>)",
		);
	});

	test("percent-encoded article address resolves for chat", async () => {
		expect(await toChat("[Первые шаги](docs/guides/first%20steps)")).toBe(
			"[Первые шаги](</-/-/-/-/docs/guides/first steps.md>)",
		);
	});

	test("pipe inside a link in a chat table row is escaped so the row keeps its cells", async () => {
		expect(await toChat(table("| [Итоги | Q3](<docs/guides/Итоги | Q3>) | 3 |"))).toBe(
			table("| [Итоги \\| Q3](</-/-/-/-/docs/guides/Итоги \\| Q3.md>) | 3 |"),
		);
	});

	test("pipe the agent already escaped in a chat table link stays escaped", async () => {
		expect(await toChat(table("| [Итоги \\| Q3](<docs/guides/Итоги \\| Q3>) | 3 |"))).toBe(
			table("| [Итоги \\| Q3](</-/-/-/-/docs/guides/Итоги \\| Q3.md>) | 3 |"),
		);
	});

	test("address with a bare percent sign is kept as written", async () => {
		expect(await toChat("[Скидки](docs/sale-100%)")).toBe("[Скидки](docs/sale-100%)");
	});

	test("file link with spaces is wrapped for chat markdown", async () => {
		expect(await toChat("[audio](<docs/guides/setup@resources/Стандартная запись 4.mp3>)")).toBe(
			"[audio](<docs/guides/setup@resources/Стандартная запись 4.mp3>)",
		);
	});
});

describe("LinkAdapter.toExternal", () => {
	const toExternal = (markdown: string, domain: string) =>
		LinkAdapter.toExternal(markdown, createWorkspaceManager(), domain);

	test("domain is prepended to the route path", async () => {
		expect(await toExternal("[Введение](docs/intro)", "https://app.gram.ax")).toBe(
			"[Введение](https://app.gram.ax/-/-/-/-/docs/intro.md)",
		);
	});

	test("without a domain the route path is used", async () => {
		expect(await toExternal("[Введение](docs/intro)", "")).toBe("[Введение](/-/-/-/-/docs/intro.md)");
	});

	test("unknown target is left untouched", async () => {
		expect(await toExternal("[Нет](docs/missing)", "https://app.gram.ax")).toBe("[Нет](docs/missing)");
	});
});

describe("LinkAdapter.toAgentItemPath", () => {
	test("strips the markdown extension", () => {
		expect(LinkAdapter.toAgentItemPath("guides/setup.md")).toBe("guides/setup");
	});

	test("maps category index to a trailing slash", () => {
		expect(LinkAdapter.toAgentItemPath("guides/api/_index.md")).toBe("guides/api/");
		expect(LinkAdapter.toAgentItemPath("_index.md")).toBe("");
	});

	test("keeps dots inside names", () => {
		expect(LinkAdapter.toAgentItemPath("notes/v1.2-release.md")).toBe("notes/v1.2-release");
	});

	test("normalizes separators and leading slashes", () => {
		expect(LinkAdapter.toAgentItemPath("  /guides\\setup.md  ")).toBe("guides/setup");
	});
});

describe("LinkAdapter.toGramaxItemPath", () => {
	test("trailing slash selects a category, otherwise an article", () => {
		expect(LinkAdapter.toGramaxItemPath("guides/setup")).toBe("guides/setup.md");
		expect(LinkAdapter.toGramaxItemPath("guides/")).toBe("guides/_index.md");
		expect(LinkAdapter.toGramaxItemPath("guides/setup/")).toBe("guides/setup/_index.md");
		expect(LinkAdapter.toGramaxItemPath("")).toBe("_index.md");
	});

	test("accepts gramax .md and _index.md without doubling the extension", () => {
		expect(LinkAdapter.toGramaxItemPath("guides/setup.md")).toBe("guides/setup.md");
		expect(LinkAdapter.toGramaxItemPath("guides/_index.md")).toBe("guides/_index.md");
		expect(LinkAdapter.toGramaxItemPath("_index.md")).toBe("_index.md");
	});
});

describe("LinkAdapter.isCategory", () => {
	test("trailing slash marks a category", () => {
		expect(LinkAdapter.isCategory("guides/setup")).toBe(false);
		expect(LinkAdapter.isCategory("guides/setup/")).toBe(true);
		expect(LinkAdapter.isCategory("")).toBe(true);
	});

	test("_index.md is a category", () => {
		expect(LinkAdapter.isCategory("guides/_index.md")).toBe(true);
		expect(LinkAdapter.isCategory("_index.md")).toBe(true);
		expect(LinkAdapter.isCategory("guides/setup.md")).toBe(false);
	});
});

describe("LinkAdapter.toAgentResource", () => {
	const articlePath = new Path("docs/guides/setup.md");
	const docs = createCatalog("docs", DOCS_ITEMS) as never;

	test("file next to the article", async () => {
		expect(await LinkAdapter.toAgentResource(docs, articlePath, new Path("docs/guides/EPIC.pdf"))).toEqual(
			own("EPIC.pdf"),
		);
	});

	test("round trip with fromAgentFileHref", async () => {
		const ref = await LinkAdapter.toAgentResource(docs, articlePath, new Path("docs/guides/EPIC.pdf"));
		expect(LinkAdapter.fromAgentFileHref(LinkAdapter.formatResourceHref(ref as ResourceRef))).toBe(
			"docs/guides/EPIC.pdf",
		);
	});

	test("an article outside the catalog has no agent address", async () => {
		expect(
			await LinkAdapter.toAgentResource(docs, new Path("other/handbook.md"), new Path("other/EPIC.pdf")),
		).toBeNull();
	});

	test("file of a skill is addressed through the skill and resolves back to its folder", async () => {
		const ref = await LinkAdapter.toAgentResource(
			docs,
			new Path(SKILL_PATH),
			new Path("docs/.gramax/agent/skills/scheme.png"),
		);
		expect(ref).toEqual(resource("@skills/tables", "scheme.png"));
		expect(LinkAdapter.fromAgentFileHref(LinkAdapter.formatResourceHref(ref as ResourceRef))).toBe(
			"docs/.gramax/agent/skills/scheme.png",
		);
	});

	test("article of a catalog below the workspace root is addressed by the catalog name", async () => {
		const tools = createCatalog("shared-kit", TOOLS_ITEMS, undefined, ".workspace/tools") as never;
		const ref = await LinkAdapter.toAgentResource(
			tools,
			new Path(".workspace/tools/fragments/a.md"),
			new Path(".workspace/tools/fragments/EPIC.pdf"),
		);
		expect(ref).toEqual({ ...resource("fragments/a", "EPIC.pdf"), catalogName: "shared-kit" });
	});
});

describe("LinkAdapter.isResourceFile", () => {
	test("files next to articles are resources, articles and service files are not", () => {
		expect(LinkAdapter.isResourceFile(new Path("guides/Отчёт (1).pdf"))).toBe(true);
		expect(LinkAdapter.isResourceFile(new Path("guides/flow.mermaid"))).toBe(true);
		expect(LinkAdapter.isResourceFile(new Path("guides/setup.md"))).toBe(false);
		expect(LinkAdapter.isResourceFile(new Path(".doc-root.yaml"))).toBe(false);
		expect(LinkAdapter.isResourceFile(new Path(".gramax/agent/skills/scheme.png"))).toBe(false);
	});
});

describe("LinkAdapter in a version of a catalog", () => {
	const versionArticle = `${VERSION}/guides/setup.md`;
	const context = (source: string, syntax?: Syntax) => createContext(source, syntax, versionArticle, VERSION);

	test("links inside the version resolve in the version", async () => {
		const source = "[Введение](./../intro) [Раздел](./) [EPIC.pdf](./EPIC.pdf)";
		const versionContext = context(source);
		expect(await linkAdapter.expandToAgentView(source, versionContext)).toBe(
			`[Введение](${VERSION}/intro) [Раздел](${VERSION}/guides/) [EPIC.pdf](@resources/r1)`,
		);
		expect(handlesOf(versionContext).resolve("@resources/r1")).toEqual({
			...own("EPIC.pdf"),
			catalogName: VERSION,
		});
	});

	test("the syntax of the version's catalog is kept", async () => {
		expect(
			await linkAdapter.applyAgentViewToStorage("[Справочник](other/handbook)", context("", Syntax.github)),
		).toBe("[Справочник](./../../other/handbook.md)");
	});
});

describe("LinkAdapter with a catalog below the workspace root", () => {
	const toolsArticle = ".workspace/tools/fragments/a.md";

	test("link into it is addressed by the catalog name", async () => {
		const source = "[A](./../../.workspace/tools/fragments/a)";
		expect(await linkAdapter.expandToAgentView(source, createContext(source))).toBe("[A](shared-kit/fragments/a)");
	});

	test("agent link into it becomes a path to its folder", async () => {
		expect(await linkAdapter.applyAgentViewToStorage("[A](shared-kit/fragments/a)", createContext(""))).toBe(
			"[A](./../../.workspace/tools/fragments/a.md)",
		);
	});

	test("links from its articles resolve through its folder", async () => {
		const source = "[Введение](./../../../docs/intro) [Раздел](./) [EPIC.pdf](./EPIC.pdf)";
		const context = createContext(source, undefined, toolsArticle, "shared-kit");
		const agentView = await linkAdapter.expandToAgentView(source, context);

		expect(agentView).toBe("[Введение](docs/intro) [Раздел](shared-kit/fragments/) [EPIC.pdf](@resources/r1)");
		expect(await linkAdapter.applyAgentViewToStorage(agentView, context)).toBe(source);
	});

	test("chat link to it becomes its route", async () => {
		expect(await LinkAdapter.toChat("[A](shared-kit/fragments/a)", createWorkspaceManager())).toBe(
			"[A](/-/-/-/-/.workspace/tools/fragments/a.md)",
		);
	});
});

describe("LinkAdapter.fromAgentFileHref", () => {
	test("returns workspace path for article file links", () => {
		expect(LinkAdapter.fromAgentFileHref("docs/guides/setup@resources/EPIC.pdf")).toBe("docs/guides/EPIC.pdf");
	});

	test("returns workspace path for category file links", () => {
		expect(LinkAdapter.fromAgentFileHref("docs/guides/@resources/EPIC.pdf")).toBe("docs/guides/EPIC.pdf");
		expect(LinkAdapter.fromAgentFileHref("docs/guides/setup/@resources/spec.docx")).toBe(
			"docs/guides/setup/spec.docx",
		);
	});

	test("external and article links return null", () => {
		expect(LinkAdapter.fromAgentFileHref("https://gramax.io/file.pdf")).toBeNull();
		expect(LinkAdapter.fromAgentFileHref("docs/intro")).toBeNull();
		expect(LinkAdapter.fromAgentFileHref("docs/guides/EPIC.pdf")).toBeNull();
	});

	test("catalog root resource href maps to workspace path", () => {
		expect(LinkAdapter.fromAgentFileHref("docs@resources/EPIC.pdf")).toBe("docs/EPIC.pdf");
		expect(LinkAdapter.fromAgentFileHref("<docs/guides/setup@resources/EPIC.pdf>")).toBe("docs/guides/EPIC.pdf");
	});
});

describe("LinkAdapter in chat with file numbers", () => {
	const ownHref = (name: string) => `docs/guides/setup@resources/${name}`;

	test("chat shows the real file address for a number and keeps an unknown one as it is", async () => {
		const handles = new AgentFileHandler();
		handles.issue(own(REPORT));
		expect(
			await LinkAdapter.toChat(
				"[Отчёт](@resources/r1) и [план](@resources/r9)",
				createWorkspaceManager(),
				handles,
			),
		).toBe(`[Отчёт](<${ownHref(REPORT)}>) и [план](@resources/r9)`);
	});

	test("chat keeps an image with an unknown number visible as its address", async () => {
		expect(
			await LinkAdapter.toChat("до ![](@resources/r9) после", createWorkspaceManager(), new AgentFileHandler()),
		).toBe("до @resources/r9 после");
	});

	test("chat shows the real file address for a number in a tag path", async () => {
		const handles = new AgentFileHandler();
		handles.issue(own("a.svg"));
		expect(
			await LinkAdapter.toChat(
				'<drawio path="@resources/r1" /> <drawio path="@resources/r9" />',
				createWorkspaceManager(),
				handles,
			),
		).toBe(`<drawio path="${ownHref("a.svg")}" /> <drawio path="@resources/r9" />`);
	});

	test("numbers and attachments in a streamed chat answer are not links", () => {
		expect(LinkAdapter.isUnopenableAgentHref("@resources/r3")).toBe(true);
		expect(LinkAdapter.isUnopenableAgentHref("@attachments/a1")).toBe(true);
	});
});

describe("LinkAdapter.isSecretsSettingsHref", () => {
	test("recognizes the keys-and-passwords settings address", () => {
		expect(LinkAdapter.isSecretsSettingsHref("@settings/keys-passwords")).toBe(true);
		expect(LinkAdapter.isSecretsSettingsHref("</@settings/keys-passwords/>")).toBe(true);
	});

	test("other addresses are not the settings link", () => {
		expect(LinkAdapter.isSecretsSettingsHref("@settings/other")).toBe(false);
		expect(LinkAdapter.isSecretsSettingsHref("docs/@settings/keys-passwords")).toBe(false);
		expect(LinkAdapter.isSecretsSettingsHref("https://gramax.io/@settings/keys-passwords")).toBe(false);
	});
});
