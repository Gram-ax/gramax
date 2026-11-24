import type GitSourceData from "@ext/git/core/model/GitSourceData.schema";
import type GitStorageData from "@ext/git/core/model/GitStorageData";
import SourceType from "@ext/storage/logic/SourceDataProvider/model/SourceType";
import getUrlFromGitStorageData from "./getUrlFromGitStorageData";

const makeData = (data: Partial<GitStorageData>, source: Partial<GitSourceData> = {}): GitStorageData => ({
	name: "repo",
	group: "group",
	source: { sourceType: SourceType.git, domain: "git.example.com", token: "", ...source } as GitSourceData,
	...data,
});

describe("getUrlFromGitStorageData", () => {
	test("собирает url из домена, группы и имени", () => {
		expect(getUrlFromGitStorageData(makeData({}))).toBe("https://git.example.com/group/repo");
	});

	test("вложенная группа остаётся как есть", () => {
		expect(getUrlFromGitStorageData(makeData({ group: "a/b/c" }))).toBe("https://git.example.com/a/b/c/repo");
	});

	test("добавляет .git по запросу", () => {
		expect(getUrlFromGitStorageData(makeData({}), true)).toBe("https://git.example.com/group/repo.git");
	});

	test("берёт протокол из источника", () => {
		expect(getUrlFromGitStorageData(makeData({}, { protocol: "http" }))).toBe("http://git.example.com/group/repo");
	});

	test("пустая группа не даёт двойной слэш", () => {
		expect(getUrlFromGitStorageData(makeData({ group: "" }))).toBe("https://git.example.com/repo");
		expect(getUrlFromGitStorageData(makeData({ group: "" }), true)).toBe("https://git.example.com/repo.git");
	});

	test("отсутствующая группа (parseStorageUrl отдаёт null для репозитория в корне) не попадает в url", () => {
		expect(getUrlFromGitStorageData(makeData({ group: null }))).toBe("https://git.example.com/repo");
		expect(getUrlFromGitStorageData(makeData({ group: undefined }), true)).toBe("https://git.example.com/repo.git");
	});

	test("явный url имеет приоритет над группой и именем", () => {
		expect(getUrlFromGitStorageData(makeData({ url: "https://other.example.com/x/y.git", group: "" }))).toBe(
			"https://other.example.com/x/y.git",
		);
	});

	test("url без протокола дополняется протоколом источника", () => {
		expect(getUrlFromGitStorageData(makeData({ url: "other.example.com/x/y.git" }, { protocol: "http" }))).toBe(
			"http://other.example.com/x/y.git",
		);
	});
});
