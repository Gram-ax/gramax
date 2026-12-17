import Path from "@core/FileProvider/Path/Path";
import type PrivateParserContext from "@ext/markdown/core/Parser/ParserContext/PrivateParserContext";
import { existsSync, readFileSync } from "fs";
import { join } from "path";

export const fixtureParserContext = (dir: string, parser?: unknown): PrivateParserContext => {
	const resources = new Set<string>();
	const fragmentArticle = (id: string) => ({
		id,
		ref: { path: new Path(`${id}.md`) },
		props: {},
		beginParse: () => () => undefined,
		isParseStale: () => true,
		parsedContent: { peek: (): null => null, tryWrite: async <T>(write: () => Promise<T>) => write() },
		getContent: async () => readFileSync(join(dir, `${id}.md`), "utf8"),
		getTitle: () => id,
		diskSignatureOf: (): undefined => undefined,
	});
	const fragmentProvider = {
		getArticle: (id: string) => (existsSync(join(dir, `${id}.md`)) ? fragmentArticle(id) : null),
		getRenderData: async (id: string) => ({
			id,
			title: id,
			content: [
				{
					// biome-ignore lint/style/useNamingConvention: Markdoc format key
					$$mdtype: "Node",
					type: "paragraph",
					children: [readFileSync(join(dir, `${id}.md`), "utf8").trim()],
				},
			],
		}),
	};
	const catalog = {
		name: "fixtures",
		basePath: new Path(""),
		customProviders: {
			fragmentProvider,
			commentProvider: { assignComment: () => undefined },
			iconProvider: { getIconByCode: async () => "" },
		},
		props: {},
		getRootCategory: () => null,
		toCatalogRelativePath: (path: Path) => path,
		getRootCategoryRef: () => ({ path: new Path("fixtures/index.md") }),
	};
	const article = {
		ref: { path: new Path("article.md") },
		props: {},
		logicPath: "fixtures/article",
		parsedContent: null,
	};
	const context = {
		getLinkManager: () => ({ set: () => undefined, getAbsolutePath: (path: Path) => path }),
		getTablesManager: () => ({
			getTableWithRefs: async () => {
				// Strip machine paths from the stack, or snapshots become machine-dependent.
				const error = new Error("fixtures have no tables");
				error.stack = "fixtures";
				throw error;
			},
		}),
		getResourceManager: () => ({
			set: (path: Path) => {
				resources.add(path.value);
			},
			getAbsolutePath: (path: Path) => path,
			resources: () => [...resources],
		}),
		getCatalog: () => catalog,
		getArticle: () => article,
		getItemByPath: () => null,
		getBasePath: () => new Path(""),
		getRootPath: () => new Path(""),
		getRootLogicPath: () => "fixtures",
		getStorageId: () => "fixtures",
		getLanguage: () => "ru",
		getProp: () => undefined,
		getDiagramRendererServerUrl: () => "",
		getUserByMail: () => null,
		getWorkspaceManager: () => null,
		getRepositoryProvider: () => null,
		createContext: () => context,
		getEmbeddingChain: (): string[] => [],
		getEmbeddingRoot: () => context,
		dependOnScope: () => undefined,
		dependOn: () => undefined,
		markIncomplete: () => undefined,
		dependencies: () => ({ list: [], complete: true }),
		parsesFromScratch: () => false,
		fragment: new Set<string>(),
		icons: new Set<string>(),
		questions: new Map(),
		fp: null,
		// Tags without an editor node (e.g. formula) call `parser.getRenderMarkdownIt`.
		parser: parser ?? null,
		formatter: null,
	};
	return context as unknown as PrivateParserContext;
};

const CONTEXT_ATTRS = new Set(["renderSrc"]);

export const withoutContextAttrs = (node: unknown): unknown => {
	if (Array.isArray(node)) return node.map(withoutContextAttrs);
	if (!node || typeof node !== "object") return node;
	const copy: Record<string, unknown> = { ...(node as Record<string, unknown>) };
	if (copy.attrs && typeof copy.attrs === "object") {
		const attrs = { ...(copy.attrs as Record<string, unknown>) };
		for (const name of CONTEXT_ATTRS) if (name in attrs) attrs[name] = null;
		copy.attrs = attrs;
	}
	if (Array.isArray(copy.content)) copy.content = copy.content.map(withoutContextAttrs);
	return copy;
};
