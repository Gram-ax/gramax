import Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import type { ReadonlyCatalog } from "@core/FileStructue/Catalog/ReadonlyCatalog";
import { lfsPointer } from "@ext/git/core/GitCommands/LibGit2IntermediateCommands";
import SourceType from "@ext/storage/logic/SourceDataProvider/model/SourceType";
import { MultiLock } from "@ics/article-search-utils";
import { SearchArticleParser } from "./SearchArticleParser";

jest.mock("@app/resolveModule/env", () => ({
	...jest.requireActual("@app/resolveModule/env"),
	getExecutingEnvironment: () => "docportal",
}));
jest.mock("@ext/git/core/GitCommands/LibGit2IntermediateCommands", () => ({ lfsPointer: jest.fn() }));

const POINTER = { oid: "b42597e89bf6272c91dbf5c372b6a0eb32fdb9aa337fc79725095679288a802d", size: 31189 };

// A bare catalog of a portal: its files are read from the git tree of HEAD
const gitTreeFp = {
	getNativeScope: () => ({
		scope: { kind: "git", repo: "/app/data/catalog", scope: "HEAD" },
		scopedPath: "obuchenie.pptx",
	}),
};

const parseAttachment = async () => {
	const pullLfsObjects = jest.fn().mockResolvedValue(undefined);
	const parseResourceFile = jest.fn().mockResolvedValue({ hash: "content-hash", items: [] });
	const catalog = {
		name: "catalog",
		props: { language: "none" },
		repo: {
			gvc: { pullLfsObjects },
			isBare: true,
			storage: {
				getSourceName: jest.fn().mockResolvedValue("gitlab.example.com"),
				getType: jest.fn().mockResolvedValue(SourceType.gitLab),
			},
		},
	} as unknown as ReadonlyCatalog;
	const article = {
		logicPath: "catalog/article",
		ref: { path: { value: "catalog/article.md" } },
		props: { properties: [] },
		getTitle: () => "Article",
	} as unknown as Article;
	const resourceManager = {
		getContent: jest.fn(),
		getAbsolutePath: jest.fn(() => new Path("catalog/obuchenie.pptx")),
		resolveStored: jest.fn(async () => null),
	};

	await new SearchArticleParser({
		resourceParseClient: { parseResource: jest.fn(), parseResourceFile },
		tablesManager: {} as never,
	} as never).parseResourceArticles(
		[new Path("obuchenie.pptx")],
		resourceManager as never,
		gitTreeFp as never,
		"workspace",
		article,
		catalog,
		{},
		[],
		new MultiLock(),
	);

	return { pullLfsObjects, parseResourceFile };
};

describe("SearchArticleParser on a portal, an attachment stored in Git LFS", () => {
	const tokens = { AUTO_PULL_TOKEN: process.env.AUTO_PULL_TOKEN, WEBHOOK_TOKEN: process.env.WEBHOOK_TOKEN };

	beforeEach(() => (lfsPointer as jest.Mock).mockResolvedValue(POINTER));

	afterEach(() => {
		for (const [name, value] of Object.entries(tokens)) {
			if (value === undefined) delete process.env[name];
			else process.env[name] = value;
		}
	});

	it("is pulled with the portal's token before the worker reads it", async () => {
		process.env.AUTO_PULL_TOKEN = "portal-token";

		const { pullLfsObjects, parseResourceFile } = await parseAttachment();

		expect(pullLfsObjects).toHaveBeenCalledWith(expect.anything(), [new Path("obuchenie.pptx")], false, undefined);
		const [sourceData] = pullLfsObjects.mock.calls[0];
		expect(sourceData.token).toBe("portal-token");
		expect(sourceData.domain).toBe("gitlab.example.com");
		expect(pullLfsObjects.mock.invocationCallOrder[0]).toBeLessThan(parseResourceFile.mock.invocationCallOrder[0]);
	});

	it("is left to the worker as it is when the portal has no token", async () => {
		delete process.env.AUTO_PULL_TOKEN;
		delete process.env.WEBHOOK_TOKEN;

		const { pullLfsObjects, parseResourceFile } = await parseAttachment();

		expect(pullLfsObjects).not.toHaveBeenCalled();
		expect(parseResourceFile).toHaveBeenCalledTimes(1);
	});

	it("pulls nothing for a file that is not a pointer", async () => {
		process.env.AUTO_PULL_TOKEN = "portal-token";
		(lfsPointer as jest.Mock).mockResolvedValue(null);

		const { pullLfsObjects, parseResourceFile } = await parseAttachment();

		expect(pullLfsObjects).not.toHaveBeenCalled();
		expect(parseResourceFile).toHaveBeenCalledTimes(1);
	});
});
