import type { CloneListItem } from "@ext/git/actions/Source/components/CloneFields";
import GitPaginatedProjectList from "@ext/git/actions/Source/Git/logic/GitPaginatedProjectList";
import type GitSourceApi from "@ext/git/actions/Source/GitSourceApi";
import type { GitRepsPageData } from "@ext/git/actions/Source/model/GitRepsApiData";

const makeApi = (pages: GitRepsPageData[][]) => {
	const getPageProjects = jest.fn(async (fromPage: number, toPage: number) =>
		pages.slice(fromPage - 1, toPage).flat(),
	);
	return { api: { defaultPerPage: 2, getPageProjects } as unknown as GitSourceApi, getPageProjects };
};

const page = (n: number, totalPages: number, paths: string[]): GitRepsPageData[] => [
	{ repDatas: paths.map((path) => ({ path, lastActivity: 0 })), page: n, totalPages, totalPathsCount: undefined },
];

const lastModel = (list: GitPaginatedProjectList) => {
	let model: CloneListItem[] = [];
	list.onPagesFetched((m) => {
		model = m;
	});
	return () => model.map((item) => item.path);
};

describe("GitPaginatedProjectList", () => {
	it("перезапуск загрузки не дублирует репозитории", async () => {
		const { api } = makeApi([page(1, 1, ["OlesyaTest/Catalog1"])]);
		const list = new GitPaginatedProjectList(api);
		const paths = lastModel(list);

		await list.startLoading();
		await list.startLoading();

		expect(paths()).toEqual(["OlesyaTest/Catalog1"]);
	});

	it("два одновременных запуска дают один список", async () => {
		const { api } = makeApi([page(1, 2, ["a/1", "a/2"]), page(2, 2, ["a/3"])]);
		const list = new GitPaginatedProjectList(api);
		const paths = lastModel(list);

		await Promise.all([list.startLoading(), list.startLoading()]);

		expect(paths()).toEqual(["a/1", "a/2", "a/3"]);
	});

	it("повторный запуск отдает готовый список новому подписчику без нового запроса", async () => {
		const { api, getPageProjects } = makeApi([page(1, 1, ["a/1"])]);
		const list = new GitPaginatedProjectList(api);
		lastModel(list);
		await list.startLoading();

		const paths = lastModel(list);
		await list.startLoading();

		expect(paths()).toEqual(["a/1"]);
		expect(getPageProjects).toHaveBeenCalledTimes(1);
	});

	it("после ошибки загрузку можно повторить", async () => {
		const { api, getPageProjects } = makeApi([page(1, 1, ["a/1"])]);
		getPageProjects.mockRejectedValueOnce(new Error("network"));
		const list = new GitPaginatedProjectList(api);
		const paths = lastModel(list);

		await expect(list.startLoading()).rejects.toThrow("network");
		await list.startLoading();

		expect(paths()).toEqual(["a/1"]);
	});
});
