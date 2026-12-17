/**
 * @jest-environment node
 */
import getAvailableCatalogsServer from "@app/utils/getAvailableCatalogsServer";
import type Context from "@core/Context/Context";
import User from "@ext/security/logic/User/User";
import SourceType from "@ext/storage/logic/SourceDataProvider/model/SourceType";
import CatalogExistsError from "@ext/storage/models/CatalogExistsError";
import getCatalogRepositoryName from "./getCatalogRepositoryName";
import initNewCatalog from "./initNewCatalog";
import prepareNewCatalog from "./prepareNewCatalog";

const mockAssertStorageExist = jest.fn();
jest.mock("@app/utils/getAvailableCatalogsServer", () => jest.fn());
jest.mock("@ext/git/actions/Source/makeSourceApi", () => ({
	makeSourceApi: () => ({ assertStorageExist: mockAssertStorageExist }),
}));

const GES_URL = "https://ges.example";

const catalogNamed = (name: string, hasSource = false) => ({
	name,
	props: { title: name },
	repo: {
		storage: hasSource
			? {
					getSourceName: () => "source",
					getType: async () => SourceType.gitLab,
					getGroup: async () => "docs/team",
					getName: async () => name,
				}
			: undefined,
	},
	setRepository: jest.fn(),
});

const setUp = () => {
	jest.mocked(getAvailableCatalogsServer).mockReset();
	mockAssertStorageExist.mockReset();
	const catalogs = [catalogNamed("untitled-3"), catalogNamed("notes"), catalogNamed("published", true)];
	const updateProps = jest.fn(async ({ catalogName, props }) => {
		const renamed = catalogNamed(props.url);
		renamed.props.title = props.title;
		catalogs[catalogs.findIndex((catalog) => catalog.name === catalogName)] = renamed;
		return { repositoryName: props.url, title: props.title };
	});
	const getCatalog = async (name: string) => catalogs.find((catalog) => catalog.name === name);
	const getContextlessCatalog = jest.fn(getCatalog);
	const fileProvider = {};
	const workspace = {
		path: () => "workspace",
		config: async () => ({ enterprise: { gesUrl: GES_URL } }),
		getCatalog,
		getContextlessCatalog,
		getFileProvider: () => fileProvider,
		getAllCatalogs: () => new Map(catalogs.map((catalog) => [catalog.name, catalog])),
	};
	const source = { sourceType: SourceType.gitLab, domain: "ges.example", token: "ges-token" };
	const repo = { storage: { getSourceName: async () => "source" } };
	const initNew = jest.fn(async () => repo);
	const app = {
		wm: { current: () => workspace },
		rp: { getSourceDatas: () => [source], getSourceUserInfo: () => undefined, initNew },
		em: { getConfig: () => ({ gesUrl: GES_URL }) },
		amp: { current: () => null },
		enterpriseCloudManager: { getConfig: async () => ({}) },
		settings: { resolveServices: () => ({}) },
		conf: { isReadOnly: true },
		sitePresenterFactory: {
			fromContext: () => ({
				serializeCatalogProps: async (catalog: Awaited<ReturnType<typeof getCatalog>>) => ({
					repositoryName: catalog.name,
					title: catalog.props.title,
				}),
			}),
		},
	};
	const commands = { catalog: { updateProps: { do: updateProps } } };
	for (const command of [getCatalogRepositoryName, prepareNewCatalog, initNewCatalog]) {
		Reflect.set(command, "_app", app);
		Reflect.set(command, "_commands", commands);
	}
	return { updateProps, initNew, getCatalog, getContextlessCatalog, fileProvider, repo, source };
};

describe("enterprise/initNewCatalog", () => {
	afterEach(() => jest.restoreAllMocks());

	const ctx = { user: new User() } as Context;
	const publish = () =>
		initNewCatalog.do(
			initNewCatalog.params(
				ctx,
				{ repositoryName: "untitled-3" },
				{ name: "guide", group: "docs/team", title: "Guide" },
			),
		);

	test("leaves local settings and name intact when GES rejects the reservation", async () => {
		const { updateProps, initNew, getCatalog } = setUp();
		answerWith({}, 409);

		await expect(publish()).resolves.toEqual({ success: false, errorCode: "REPOSITORY_ALREADY_EXISTS" });
		expect(mockAssertStorageExist).not.toHaveBeenCalled();
		expect(updateProps).not.toHaveBeenCalled();
		expect(initNew).not.toHaveBeenCalled();
		await expect(getCatalog("untitled-3")).resolves.toMatchObject({ props: { title: "untitled-3" } });
	});

	test("leaves local settings and name intact when GitLab reports a late conflict", async () => {
		const { updateProps, initNew, getCatalog } = setUp();
		answerWith({});
		mockAssertStorageExist.mockRejectedValue(new CatalogExistsError("GitLab", "guide"));

		await expect(publish()).resolves.toEqual({ success: false, errorCode: "REPOSITORY_ALREADY_EXISTS" });
		expect(updateProps).not.toHaveBeenCalled();
		expect(initNew).not.toHaveBeenCalled();
		await expect(getCatalog("untitled-3")).resolves.toMatchObject({ props: { title: "untitled-3" } });
	});

	test("renames after both remote checks and attaches the repository to the reloaded catalog", async () => {
		const { updateProps, initNew, getCatalog, getContextlessCatalog, fileProvider, repo, source } = setUp();
		const reserve = answerWith({});

		await expect(publish()).resolves.toEqual({
			success: true,
			catalogProps: { repositoryName: "guide", title: "Guide" },
		});
		expect(reserve.mock.invocationCallOrder[0]).toBeLessThan(mockAssertStorageExist.mock.invocationCallOrder[0]);
		expect(mockAssertStorageExist.mock.invocationCallOrder[0]).toBeLessThan(
			updateProps.mock.invocationCallOrder[0],
		);
		expect(updateProps.mock.invocationCallOrder[0]).toBeLessThan(initNew.mock.invocationCallOrder[0]);
		expect(updateProps).toHaveBeenCalledWith({
			ctx,
			catalogName: "untitled-3",
			props: { title: "Guide", url: "guide" },
		});
		expect(getContextlessCatalog.mock.calls).toEqual([["untitled-3"], ["guide"], ["guide"]]);
		const renamed = await getCatalog("guide");
		expect(initNew).toHaveBeenCalledWith(renamed, fileProvider, { name: "guide", group: "docs/team", source });
		expect(renamed.setRepository).toHaveBeenCalledWith(repo);
	});

	test("propagates other initialization errors", async () => {
		const { updateProps } = setUp();
		answerWith({});
		const error = new Error("storage unavailable");
		mockAssertStorageExist.mockRejectedValue(error);
		await expect(publish()).rejects.toBe(error);
		expect(updateProps).not.toHaveBeenCalled();
	});

	test("keeps the existing title when the init request omits it", async () => {
		const { updateProps } = setUp();
		answerWith({});

		await expect(
			initNewCatalog.do(
				initNewCatalog.params(ctx, { repositoryName: "notes" }, { name: "notes", group: "docs/team" }),
			),
		).resolves.toEqual({ success: true, catalogProps: { repositoryName: "notes", title: "notes" } });
		expect(updateProps).not.toHaveBeenCalled();
	});
});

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

	test("refuses a duplicate display title in the workspace when the repository name is free", async () => {
		const { updateProps } = setUp();
		answerWith({ group: "docs/team", repositoryName: "guide", isRepositoryNameAlreadyExists: false });

		const result = await prepareNewCatalog.do({
			ctx: null,
			oldCatalogName: "untitled-3",
			newCatalogTitle: "  NOTES  ",
			newRepositoryName: "guide",
		});

		expect(result).toEqual({ success: false, errorCode: "CATALOG_TITLE_ALREADY_EXISTS" });
		expect(updateProps).not.toHaveBeenCalled();
	});

	test.each([
		{ title: "Guide", repositoryName: "guide" },
		{ title: "untitled-3", repositoryName: "untitled-3" },
	])("refuses a title already used in GES when publishing $repositoryName", async ({ title, repositoryName }) => {
		const { updateProps } = setUp();
		answerWith({ group: "docs/team", repositoryName, isRepositoryNameAlreadyExists: false });
		const checkTitle = jest.fn(async () => ({ taken: true }));
		const list = jest.fn();
		jest.mocked(getAvailableCatalogsServer).mockResolvedValue({
			server: { url: GES_URL, list, checkTitle, logo: jest.fn() },
			account: "test-ges-account",
		});

		await expect(
			prepareNewCatalog.do({
				ctx: null,
				oldCatalogName: "untitled-3",
				newCatalogTitle: title,
				newRepositoryName: repositoryName,
			}),
		).resolves.toEqual({ success: false, errorCode: "CATALOG_TITLE_ALREADY_EXISTS" });
		expect(checkTitle).toHaveBeenCalledWith(title, ["docs/team/published"]);
		expect(list).not.toHaveBeenCalled();
		expect(updateProps).not.toHaveBeenCalled();
	});

	test("falls back to available catalogs list on an older GES that does not support checkTitle", async () => {
		const { updateProps } = setUp();
		answerWith({ group: "docs/team", repositoryName: "guide", isRepositoryNameAlreadyExists: false });
		const checkTitle = jest.fn(async () => ({ supported: false as const }));
		const list = jest.fn(async () => [
			{ name: "other-code", repo: "docs/team/other-code", branch: "main", title: "Guide" },
		]);
		jest.mocked(getAvailableCatalogsServer).mockResolvedValue({
			server: { url: GES_URL, list, checkTitle, logo: jest.fn() },
			account: "test-old-ges-account",
		});

		await expect(prepare()).resolves.toEqual({ success: false, errorCode: "CATALOG_TITLE_ALREADY_EXISTS" });
		expect(list).toHaveBeenCalledTimes(1);
		expect(updateProps).not.toHaveBeenCalled();
	});

	test("allows a catalog to keep its own display title when renaming its repository", async () => {
		const { updateProps } = setUp();
		answerWith({ group: "docs/team", repositoryName: "guide", isRepositoryNameAlreadyExists: false });

		const result = await prepareNewCatalog.do({
			ctx: null,
			oldCatalogName: "untitled-3",
			newCatalogTitle: "untitled-3",
			newRepositoryName: "guide",
		});

		expect(result).toEqual({ success: true, data: { name: "guide", group: "docs/team", title: "untitled-3" } });
		expect(updateProps).not.toHaveBeenCalled();
	});

	test("stops publication before renaming when the title cannot be checked", async () => {
		const { updateProps } = setUp();
		answerWith({ group: "docs/team", repositoryName: "guide", isRepositoryNameAlreadyExists: false });
		const checkTitle = jest.fn().mockRejectedValue(new Error("GES unavailable"));
		jest.mocked(getAvailableCatalogsServer).mockResolvedValue({
			server: { url: GES_URL, list: jest.fn(), checkTitle, logo: jest.fn() },
			account: "unavailable-publish-title-account",
		});

		await expect(prepare()).resolves.toEqual({ success: false, errorCode: "CATALOG_TITLE_CHECK_FAILED" });
		expect(updateProps).not.toHaveBeenCalled();
	});

	test("returns the checked title and target without renaming the local catalog", async () => {
		const { updateProps } = setUp();
		answerWith({ group: "docs/team", repositoryName: "guide", isRepositoryNameAlreadyExists: false });
		const checkTitle = jest.fn(async () => ({ taken: false }));
		jest.mocked(getAvailableCatalogsServer).mockResolvedValue({
			server: { url: GES_URL, list: jest.fn(), checkTitle, logo: jest.fn() },
			account: "changed-title-account",
		});

		const result = await prepare();

		expect(checkTitle).toHaveBeenCalledWith("Guide", ["docs/team/published"]);
		expect(updateProps).not.toHaveBeenCalled();
		expect(result).toEqual({
			success: true,
			data: { name: "guide", group: "docs/team", title: "Guide" },
		});
	});
});
