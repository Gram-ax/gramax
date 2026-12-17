import type Context from "@core/Context/Context";
import Path from "@core/FileProvider/Path/Path";
import checkout from "./checkout";

const OLD = "a".repeat(40);
const NEW = "b".repeat(40);

const runCheckout = async ({
	catalogName,
	articlePath,
	articleExists = true,
}: {
	catalogName: string;
	articlePath: string;
	articleExists?: boolean;
}) => {
	const article = articleExists
		? { ref: { path: new Path("catalog/folder/article.md") }, reloadFromDisk: jest.fn(async () => {}) }
		: undefined;
	const catalog = {
		repo: {
			getState: jest.fn(async () => ({ inner: { value: "default" } })),
			storage: { getSourceName: jest.fn(async () => "gitlab.example.com") },
			checkout: jest.fn(async () => {}),
		},
		findItemByItemPath: jest.fn(() => article),
		getPathname: jest.fn(async (item) =>
			item
				? "gitlab.example.com/group/catalog/feature/-/folder/article"
				: "gitlab.example.com/group/catalog/feature/-",
		),
	};
	const workspace = {
		getContextlessCatalog: jest.fn(async () => catalog),
		getFileProvider: jest.fn(() => ({ exists: jest.fn(async () => articleExists) })),
	};
	const app = {
		wm: { current: () => workspace },
		rp: { getSourceData: jest.fn(() => ({})) },
		logger: { logInfo: jest.fn() },
	};

	Reflect.set(checkout, "_app", app);
	const result = await checkout.do({
		ctx: {} as Context,
		catalogName,
		branch: "feature",
		articlePath: new Path(articlePath),
		transferChanges: true,
	});

	return { result, workspace, catalog, article };
};

describe("branch checkout parameters", () => {
	test.each([
		["master", "master"],
		["test/g", "test/g"],
		["test%2Fg", "test/g"],
		["feature%2Fnested%2Fbranch", "feature/nested/branch"],
		["feature%2F%D0%B2%D0%B5%D1%82%D0%BA%D0%B0", "feature/ветка"],
		["feature%2Ftopic%2Bfix%26part%3D1%23tag", "feature/topic+fix&part=1#tag"],
		["feature%2F100%25", "feature/100%"],
		["feature%2Fliteral%252Fbranch", "feature/literal%2Fbranch"],
	])("decodes %s into the requested branch", (encodedBranch, branch) => {
		const params = checkout.params(
			null,
			{ branch: encodedBranch, catalogName: "catalog", articlePath: "catalog/article.md" },
			undefined,
			undefined,
		);

		expect(params.branch).toBe(branch);
	});
});

describe("branch checkout while viewing a revision", () => {
	test("strips commit scope from catalogName and articlePath and returns live pathname", async () => {
		const { result, workspace, catalog } = await runCheckout({
			catalogName: "catalog:commit-abc123def456",
			articlePath: "catalog:commit-abc123def456/folder/article.md",
		});

		expect(workspace.getContextlessCatalog).toHaveBeenCalledWith("catalog");
		expect(catalog.findItemByItemPath).toHaveBeenCalledWith(new Path("catalog/folder/article.md"));
		expect(result).toBe("gitlab.example.com/group/catalog/feature/-/folder/article");
	});

	test("strips dif scope from catalogName and articlePath", async () => {
		const { result, workspace, catalog } = await runCheckout({
			catalogName: `catalog:dif-${OLD}-${NEW}`,
			articlePath: `catalog:dif-${OLD}-${NEW}/folder/article.md`,
		});

		expect(workspace.getContextlessCatalog).toHaveBeenCalledWith("catalog");
		expect(catalog.findItemByItemPath).toHaveBeenCalledWith(new Path("catalog/folder/article.md"));
		expect(result).toBe("gitlab.example.com/group/catalog/feature/-/folder/article");
	});

	test("returns catalog root when revision article does not exist on the target branch", async () => {
		const { result, catalog } = await runCheckout({
			catalogName: "catalog:commit-abc123def456",
			articlePath: "catalog:commit-abc123def456/folder/article.md",
			articleExists: false,
		});

		expect(catalog.getPathname).toHaveBeenCalledWith(undefined);
		expect(result).toBe("gitlab.example.com/group/catalog/feature/-");
	});
});
