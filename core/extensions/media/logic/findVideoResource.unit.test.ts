import { getExecutingEnvironment } from "@app/resolveModule/env";
import type Context from "@core/Context/Context";
import Path from "@core/FileProvider/Path/Path";
import { ItemType } from "@core/FileStructue/Item/ItemType";
import ResourceManager from "@core/Resource/ResourceManager";
import Permission from "@ext/security/logic/Permission/Permission";
import { readPermission } from "@ext/security/logic/Permission/Permissions";
import User from "@ext/security/logic/User/User";
import findVideoResource from "./findVideoResource";

jest.mock("@app/resolveModule/env", () => ({
	...jest.requireActual("@app/resolveModule/env"),
	getExecutingEnvironment: jest.fn(() => "docportal"),
}));

class Reader extends User {
	override get type() {
		return "enterprise" as const;
	}
}

const reader = (catalog = "docs") => {
	const user = new Reader();
	user.addCatalogPermission(catalog, readPermission);
	return user;
};

const SHARED = "../../other/shared.mp4";

const setup = () => {
	const articlePath = new Path("docs/guide/video.md");
	const resourceManager = new ResourceManager(null, articlePath.parentDirectoryPath);
	resourceManager.set(new Path("./clip.mp4"));
	resourceManager.set(new Path(SHARED));

	const article = {
		type: ItemType.article,
		props: {},
		ref: { path: articlePath },
		neededPermission: new Permission([]),
		getContent: async () => "",
		beginParse: () => () => {},
		isParseStale: () => false,
		parsedContent: {
			isNull: async () => false,
			write: async (writer: () => unknown) => writer(),
			read: async (reader: (content: object) => unknown) =>
				reader({ parsedContext: { getResourceManager: () => resourceManager } }),
		},
	};
	const docs = {
		name: "docs",
		basePath: new Path("docs"),
		props: {},
		perms: new Permission([]),
		findItemByItemPath: (path: Path) => (path.value === articlePath.value ? article : undefined),
	};
	const other = { name: "other", basePath: new Path("other"), props: {}, perms: new Permission([]) };
	const catalogs = { docs, other };
	const app = {
		parser: {},
		parserContextFactory: {},
		wm: {
			current: () => ({
				getCatalog: async (name: string) => catalogs[name],
				getBaseCatalogByPath: (path: Path) =>
					Object.values(catalogs).find((catalog) => catalog.basePath.subDirectory(path) !== null),
			}),
		},
	} as unknown as Parameters<typeof findVideoResource>[0];

	const find = (src: string, user: User = reader()) =>
		findVideoResource(app, { user } as Context, "docs", {
			articlePath,
			providerType: undefined,
			src: new Path(src),
		});
	const show = (src: string) => resourceManager.set(new Path(src));
	return Object.assign(find, { docs, other, show });
};

const readerOf = (...catalogs: string[]) => {
	const user = new Reader();
	for (const catalog of catalogs) user.addCatalogPermission(catalog, readPermission);
	return user;
};

describe("findVideoResource", () => {
	afterEach(() => {
		jest.mocked(getExecutingEnvironment).mockReturnValue("docportal");
	});

	it("gives a portal reader the file the article shows", async () => {
		const find = setup();
		const found = await find("./clip.mp4");
		expect("refused" in found ? found : found.absolutePath.value).toBe("docs/guide/clip.mp4");
	});

	it("refuses a portal reader a file of the catalog the article does not show", async () => {
		const find = setup();
		expect(await find("./secret.mp4")).toEqual({ refused: "denied" });
		expect(await find("../other/article.md")).toEqual({ refused: "denied" });
	});

	it.each(["./page.html", "./image.svg", "./notes"])("refuses %s, which is no video, even shown", async (src) => {
		const find = setup();
		find.show(src);
		expect(await find(src)).toEqual({ refused: "denied" });
	});

	it.each(["../../outside.mp4", "../../../etc/passwd", "./../../docs-private/clip.mp4"])(
		"refuses %s, which leaves the catalog",
		async (src) => {
			expect(await setup()(src)).toEqual({ refused: "denied" });
		},
	);

	it("refuses a reader without rights on the catalog", async () => {
		expect(await setup()("./clip.mp4", reader("tools"))).toEqual({ refused: "denied" });
	});

	it("lets an editor reach a video its article was not parsed with yet, but not one outside the catalog", async () => {
		jest.mocked(getExecutingEnvironment).mockReturnValue("web");
		const find = setup();
		const found = await find("./just-uploaded.mp4");
		expect("refused" in found ? found : found.absolutePath.value).toBe("docs/guide/just-uploaded.mp4");
		expect(await find("../../outside.mp4")).toEqual({ refused: "denied" });
	});

	it("gives a file of the neighbouring catalog the article shows, from that catalog, to its reader", async () => {
		const find = setup();
		const found = await find(SHARED, readerOf("docs", "other"));
		expect("refused" in found ? found : [found.owner, found.absolutePath.value]).toEqual([
			find.other,
			"other/shared.mp4",
		]);
	});

	it("refuses a file of the neighbouring catalog to someone who cannot read that catalog", async () => {
		expect(await setup()(SHARED, readerOf("docs"))).toEqual({ refused: "denied" });
	});

	it("lets an editor reach a file of the neighbouring catalog, from that catalog", async () => {
		jest.mocked(getExecutingEnvironment).mockReturnValue("web");
		const find = setup();
		const found = await find(SHARED, readerOf("docs", "other"));
		expect("refused" in found ? found : found.owner).toBe(find.other);
	});
});
