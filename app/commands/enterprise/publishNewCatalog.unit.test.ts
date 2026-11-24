/**
 * @jest-environment node
 */
import CatalogExistsError from "@ext/storage/models/CatalogExistsError";
import getCatalogRepositoryName from "./getCatalogRepositoryName";
import prepareNewCatalog from "./prepareNewCatalog";

const mockAssertStorageExist = jest.fn();
jest.mock("@ext/git/actions/Source/makeSourceApi", () => ({
	makeSourceApi: () => ({ assertStorageExist: mockAssertStorageExist }),
}));

const GES_URL = "https://ges.example";

const catalogNamed = (name: string, hasSource = false) => ({
	name,
	props: { title: name },
	repo: { storage: hasSource ? { getSourceName: () => "source" } : undefined },
});

const setUp = () => {
	const updateProps = jest.fn(async ({ props }) => ({ repositoryName: props.url, title: props.title }));
	const catalogs = [catalogNamed("untitled-3"), catalogNamed("notes"), catalogNamed("published", true)];
	const workspace = {
		path: () => "workspace",
		config: async () => ({ enterprise: { gesUrl: GES_URL } }),
		getCatalog: async (name: string) => catalogs.find((catalog) => catalog.name === name),
		getAllCatalogs: () => new Map(catalogs.map((catalog) => [catalog.name, catalog])),
	};
	const app = {
		wm: { current: () => workspace },
		rp: { getSourceDatas: () => [{ domain: "ges.example", token: "ges-token" }] },
		sitePresenterFactory: { fromContext: () => ({ serializeCatalogProps: async () => ({ serialized: true }) }) },
	};
	const commands = { catalog: { updateProps: { do: updateProps } } };
	for (const command of [getCatalogRepositoryName, prepareNewCatalog]) {
		Reflect.set(command, "_app", app);
		Reflect.set(command, "_commands", commands);
	}
	return { updateProps };
};

const answerWith = (body: unknown, status = 200) =>
	jest.spyOn(global, "fetch").mockResolvedValue(new Response(JSON.stringify(body), { status }));

const requestBody = (fetchMock: jest.SpyInstance) => JSON.parse(fetchMock.mock.calls[0][1].body);

describe("enterprise/getCatalogRepositoryName", () => {
	afterEach(() => jest.restoreAllMocks());

	test("sends the names of all other local catalogs and returns the answer as is", async () => {
		setUp();
		const fetchMock = answerWith({
			group: "docs/team",
			repositoryName: "guide",
			isRepositoryNameAlreadyExists: false,
		});

		const result = await getCatalogRepositoryName.do({
			ctx: null,
			oldCatalogName: "untitled-3",
			query: { catalogTitle: "Guide" },
		});

		expect(result).toEqual({ group: "docs/team", repositoryName: "guide", isRepositoryNameAlreadyExists: false });
		expect(fetchMock.mock.calls[0][0]).toBe(`${GES_URL}/enterprise/catalogs/repository-name`);
		expect(requestBody(fetchMock)).toEqual({
			catalogTitle: "Guide",
			localCatalogRepositoryNames: ["notes", "published"],
		});
	});

	test("passes the chosen group and the typed name to GES", async () => {
		setUp();
		const fetchMock = answerWith({
			group: "other/team",
			repositoryName: "guide",
			isRepositoryNameAlreadyExists: true,
		});

		await getCatalogRepositoryName.do({
			ctx: null,
			oldCatalogName: "untitled-3",
			query: { repositoryName: "guide", group: "other/team" },
		});

		expect(requestBody(fetchMock)).toEqual({
			repositoryName: "guide",
			group: "other/team",
			localCatalogRepositoryNames: ["notes", "published"],
		});
	});

	describe("on a GES that does not know the endpoint", () => {
		beforeEach(() => {
			setUp();
			answerWith({}, 404);
			mockAssertStorageExist.mockReset();
		});

		test("asks for a group when only the title is known", async () => {
			const result = await getCatalogRepositoryName.do({
				ctx: null,
				oldCatalogName: "untitled-3",
				query: { catalogTitle: "Guide" },
			});

			expect(result).toEqual({ group: null });
		});

		test("takes a free name in the chosen group", async () => {
			mockAssertStorageExist.mockResolvedValue(undefined);

			const result = await getCatalogRepositoryName.do({
				ctx: null,
				oldCatalogName: "untitled-3",
				query: { repositoryName: "guide", group: "docs/team" },
			});

			expect(result).toEqual({
				group: "docs/team",
				repositoryName: "guide",
				isRepositoryNameAlreadyExists: false,
			});
			expect(mockAssertStorageExist).toHaveBeenCalledWith(
				expect.objectContaining({ name: "guide", group: "docs/team" }),
			);
		});

		test("takes the name of a repository GitLab already holds as taken", async () => {
			mockAssertStorageExist.mockRejectedValue(new CatalogExistsError("GitLab", "guide"));

			const result = await getCatalogRepositoryName.do({
				ctx: null,
				oldCatalogName: "untitled-3",
				query: { repositoryName: "guide", group: "docs/team" },
			});

			expect(result).toMatchObject({ isRepositoryNameAlreadyExists: true });
		});

		test("takes the name of another local catalog as taken without asking GitLab", async () => {
			const result = await getCatalogRepositoryName.do({
				ctx: null,
				oldCatalogName: "untitled-3",
				query: { repositoryName: "Notes", group: "docs/team" },
			});

			expect(result).toMatchObject({ isRepositoryNameAlreadyExists: true });
			expect(mockAssertStorageExist).not.toHaveBeenCalled();
		});
	});
});

describe("enterprise/prepareNewCatalog", () => {
	afterEach(() => jest.restoreAllMocks());

	const prepare = () =>
		prepareNewCatalog.do({
			ctx: null,
			oldCatalogName: "untitled-3",
			newCatalogTitle: "Guide",
			newRepositoryName: "guide",
		});

	test("refuses a name of another local catalog without asking GES", async () => {
		setUp();
		const fetchMock = answerWith({});

		const result = await prepareNewCatalog.do({
			ctx: null,
			oldCatalogName: "untitled-3",
			newCatalogTitle: "Notes",
			newRepositoryName: "notes",
		});

		expect(result).toEqual({ success: false, errorCode: "REPOSITORY_ALREADY_EXISTS" });
		expect(fetchMock).not.toHaveBeenCalled();
	});

	test("refuses the name of a published local catalog before renaming or asking GES", async () => {
		const { updateProps } = setUp();
		const fetchMock = answerWith({});
		const result = await prepareNewCatalog.do({
			ctx: null,
			oldCatalogName: "untitled-3",
			newCatalogTitle: "Published",
			newRepositoryName: "published",
		});
		expect(result).toEqual({ success: false, errorCode: "REPOSITORY_ALREADY_EXISTS" });
		expect(fetchMock).not.toHaveBeenCalled();
		expect(updateProps).not.toHaveBeenCalled();
	});

	test("asks the default group to check the name as is", async () => {
		setUp();
		const fetchMock = answerWith({
			group: "docs/team",
			repositoryName: "guide",
			isRepositoryNameAlreadyExists: false,
		});

		await prepare();

		expect(requestBody(fetchMock)).toEqual({
			repositoryName: "guide",
			localCatalogRepositoryNames: ["notes", "published"],
		});
	});

	test("sends the chosen group to GES", async () => {
		setUp();
		const fetchMock = answerWith({
			group: "other/team",
			repositoryName: "guide",
			isRepositoryNameAlreadyExists: false,
		});

		await prepareNewCatalog.do({
			ctx: null,
			oldCatalogName: "untitled-3",
			newCatalogTitle: "Guide",
			newRepositoryName: "guide",
			group: "other/team",
		});

		expect(requestBody(fetchMock)).toEqual({
			repositoryName: "guide",
			group: "other/team",
			localCatalogRepositoryNames: ["notes", "published"],
		});
	});

	test("asks for a group when there is none to publish to", async () => {
		const { updateProps } = setUp();
		answerWith({ group: null });

		expect(await prepare()).toEqual({ success: false, errorCode: "NO_DEFAULT_GROUP" });
		expect(updateProps).not.toHaveBeenCalled();
	});

	test("refuses a name the group or GES already holds", async () => {
		const { updateProps } = setUp();
		answerWith({ group: "docs/team", repositoryName: "guide", isRepositoryNameAlreadyExists: true });

		expect(await prepare()).toEqual({ success: false, errorCode: "REPOSITORY_ALREADY_EXISTS" });
		expect(updateProps).not.toHaveBeenCalled();
	});

	test("renames the catalog and hands back where to publish it", async () => {
		const { updateProps } = setUp();
		answerWith({ group: "docs/team", repositoryName: "guide", isRepositoryNameAlreadyExists: false });

		const result = await prepare();

		expect(updateProps).toHaveBeenCalledWith({
			ctx: null,
			catalogName: "untitled-3",
			props: { title: "Guide", url: "guide" },
		});
		expect(result).toEqual({
			success: true,
			catalogProps: { repositoryName: "guide", title: "Guide" },
			data: { name: "guide", group: "docs/team" },
		});
	});
});
