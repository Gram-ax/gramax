import Path from "@core/FileProvider/Path/Path";
import { ItemType } from "@core/FileStructue/Item/ItemType";
import HashResourceManager from "@core/Hash/HashItems/HashResourceManager";
import ResourceManager from "@core/Resource/ResourceManager";
import MimeTypes from "@core-ui/ApiServices/Types/MimeTypes";
import User from "@ext/security/logic/User/User";
import get from "./get";

type GetArgs = Parameters<typeof get.do>[0];

describe("article/resource/get command", () => {
	const runGet = (getCatalog: jest.Mock) => {
		Reflect.set(get, "_app", {
			parser: {},
			parserContextFactory: {},
			healthcheckRegistry: {},
			wm: { current: () => ({ getCatalog }) },
		});

		return get.do({
			ctx: null as unknown as GetArgs["ctx"],
			src: new Path("img.png"),
			mimeType: MimeTypes.png,
			catalogName: "missing-catalog",
			articlePath: new Path("article.md"),
			ifNotExistsErrorText: undefined as unknown as GetArgs["ifNotExistsErrorText"],
			providerType: undefined as unknown as GetArgs["providerType"],
		});
	};

	it("returns undefined instead of throwing when catalog is not found", async () => {
		const getCatalog = jest.fn().mockResolvedValue(undefined);

		await expect(runGet(getCatalog)).resolves.toBeUndefined();
		expect(getCatalog).toHaveBeenCalledWith("missing-catalog", null);
	});

	it("serves WebP resources with an image MIME type", async () => {
		const resourceManager = new ResourceManager(null, new Path("docs"));
		resourceManager.set(new Path("./image.webp"));
		const article = {
			type: ItemType.article,
			ref: { path: new Path("docs/article.md") },
			getContent: async () => "",
			beginParse: () => () => {},
			isParseStale: () => false,
			parsedContent: {
				isNull: async () => false,
				read: async (reader: (parsed: object) => unknown) =>
					reader({ parsedContext: { getResourceManager: () => resourceManager } }),
			},
		};
		const catalog = { name: "docs", basePath: new Path("docs"), findItemByItemPath: () => article };
		Reflect.set(get, "_app", {
			parser: {},
			parserContextFactory: {},
			healthcheckRegistry: {},
			wm: { current: () => ({ getCatalog: async () => catalog }) },
		});

		const result = await get.do({
			ctx: { user: new User() } as GetArgs["ctx"],
			src: new Path("image.webp"),
			mimeType: undefined,
			catalogName: "docs",
			articlePath: new Path("docs/article.md"),
			ifNotExistsErrorText: undefined,
			providerType: undefined,
		});

		expect(result.mime).toBe("image/webp");
	});

	it("serves the resource when a reload drops the article's parse right after it is cached", async () => {
		const resourceManager = new ResourceManager(null, new Path("docs"));
		resourceManager.set(new Path("./image.webp"));
		const parsedContext = { getResourceManager: () => resourceManager };
		const article = {
			type: ItemType.article,
			props: {},
			ref: { path: new Path("docs/article.md") },
			getContent: async () => "![](./image.webp)",
			beginParse: () => () => {},
			isParseStale: () => false,
			parsedContent: {
				isNull: async () => true,
				// A file-system event reloads the article from disk the moment its parse is stored.
				write: async (writer: () => Promise<unknown>) => void (await writer()),
				read: async (reader: (parsed: object) => unknown) => reader(null),
			},
		};
		const catalog = { name: "docs", basePath: new Path("docs"), findItemByItemPath: () => article };
		Reflect.set(get, "_app", {
			parser: { parse: async () => ({ editTree: {}, renderTree: {}, parsedContext }) },
			parserContextFactory: { fromArticle: async () => parsedContext },
			healthcheckRegistry: {},
			wm: { current: () => ({ getCatalog: async () => catalog }) },
		});

		const result = await get.do({
			ctx: { user: new User() } as GetArgs["ctx"],
			src: new Path("image.webp"),
			mimeType: undefined,
			catalogName: "docs",
			articlePath: new Path("docs/article.md"),
			ifNotExistsErrorText: undefined,
			providerType: undefined,
		});

		expect(result).toEqual({ hashItem: expect.any(HashResourceManager), mime: "image/webp" });
	});
});
