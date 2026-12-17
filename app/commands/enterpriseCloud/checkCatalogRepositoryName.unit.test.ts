/**
 * @jest-environment node
 */
import CatalogExistsError from "@ext/storage/models/CatalogExistsError";
import checkCatalogRepositoryName from "./checkCatalogRepositoryName";
import prepareNewCatalog from "./prepareNewCatalog";

const mockAssertStorageExist = jest.fn();
const mockGetCatalogInitData = jest.fn();
jest.mock("@app/utils/getAvailableCatalogsServer", () => jest.fn());
jest.mock("@ext/enterprise-cloud/GesCloudApi", () => ({
	GesCloudApi: jest.fn().mockImplementation(() => ({ getCatalogInitData: mockGetCatalogInitData })),
}));
jest.mock("@ext/git/actions/Source/makeSourceApi", () => ({
	makeSourceApi: () => ({ assertStorageExist: mockAssertStorageExist }),
}));

const current = { name: "draft", props: { title: "Draft" } };
const existing = { name: "existing", props: { title: "Existing" } };
const workspace = {
	path: () => "workspace",
	getCatalog: async () => current,
	getAllCatalogs: () =>
		new Map([
			[current.name, current],
			[existing.name, existing],
		]),
};
const app = {
	wm: { current: () => workspace },
	rp: { getSourceDatas: () => [{ sourceType: "GitLab" }] },
	enterpriseCloudManager: { getConfig: async () => ({ url: "https://cloud.example" }) },
};
const updateProps = jest.fn();

beforeEach(() => {
	mockAssertStorageExist.mockReset();
	mockGetCatalogInitData.mockReset();
	mockGetCatalogInitData.mockResolvedValue({ git: { group: "docs/team" } });
	Reflect.set(checkCatalogRepositoryName, "_app", app);
	Reflect.set(prepareNewCatalog, "_app", app);
	Reflect.set(prepareNewCatalog, "_commands", { catalog: { updateProps: { do: updateProps } } });
});

const check = (repositoryName: string) =>
	checkCatalogRepositoryName.do({ ctx: null, oldCatalogName: current.name, repositoryName });

test("marks a name already used by another local catalog as taken without calling GitLab", async () => {
	expect(await check("existing")).toEqual({ repositoryName: "existing", isRepositoryNameAlreadyExists: true });
	expect(mockGetCatalogInitData).not.toHaveBeenCalled();
	expect(mockAssertStorageExist).not.toHaveBeenCalled();
});

test("checks the exact repository name in the group Cloud uses for publication", async () => {
	expect(await check("Manual_Name")).toEqual({ repositoryName: "Manual_Name", isRepositoryNameAlreadyExists: false });
	expect(mockAssertStorageExist).toHaveBeenCalledWith(
		expect.objectContaining({ name: "Manual_Name", group: "docs/team" }),
	);

	mockAssertStorageExist.mockRejectedValueOnce(new CatalogExistsError("gitlab", "Manual_Name"));
	expect(await check("Manual_Name")).toEqual({ repositoryName: "Manual_Name", isRepositoryNameAlreadyExists: true });
});

test("prepares the requested Cloud title and repository without changing the catalog", async () => {
	await expect(
		prepareNewCatalog.do({
			ctx: null,
			oldCatalogName: current.name,
			newCatalogTitle: "Guide",
			newRepositoryName: "guide",
		}),
	).resolves.toEqual({ success: true, data: { name: "guide", group: "docs/team", title: "Guide" } });
	expect(updateProps).not.toHaveBeenCalled();
});
