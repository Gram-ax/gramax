import type FileProvider from "@core/FileProvider/model/FileProvider";
import { removeLegacyIndex } from "./removeLegacyIndex";

const folder = (files: string[]) => {
	const present = new Set(files);
	return {
		present,
		fp: {
			exists: jest.fn(async (path: { value: string }) => present.has(path.value)),
			delete: jest.fn(async (path: { value: string }) => void present.delete(path.value)),
		} as unknown as FileProvider,
	};
};

describe("Removing the index of a version that kept it in memory", () => {
	test("the old index goes, and the parse cache and the new index stay", async () => {
		const { fp, present } = folder([
			"index.kv",
			"info.json",
			"built-catalogs.json",
			"local7",
			"parse-cache",
			"index",
		]);

		await removeLegacyIndex(fp);

		expect([...present].sort()).toEqual(["index", "parse-cache"]);
	});

	test("a folder without the old index is left as it is", async () => {
		const { fp } = folder(["parse-cache", "index"]);

		await removeLegacyIndex(fp);

		expect(fp.delete).not.toHaveBeenCalled();
	});
});
