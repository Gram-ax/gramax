import type GitStorageData from "@ext/git/core/model/GitStorageData";
import SourceType from "@ext/storage/logic/SourceDataProvider/model/SourceType";
import { getInitStorageData } from "./getInitStorageData";

const source = (sourceType: SourceType) =>
	({ sourceType, domain: "git.example.com", token: "t", userName: "u", userEmail: "u@example.com" }) as never;

describe("connecting a catalog to a storage", () => {
	test("a plain Git storage takes the repository named by the link as it is", () => {
		const data: GitStorageData = { source: source(SourceType.git), group: "docs", name: "handbook" };
		expect(getInitStorageData(data, "my-catalog")).toEqual({
			source: data.source,
			group: "docs",
			name: "handbook",
		});
	});

	test("a provider storage puts the catalog into the chosen group under the catalog's name", () => {
		const data: GitStorageData = { source: source(SourceType.gitLab), group: "docs", name: "team" };
		expect(getInitStorageData(data, "my-catalog")).toEqual({
			source: data.source,
			group: "docs/team",
			name: "my-catalog",
		});
	});
});
