import tryOpenMergeConflict from "@ext/git/actions/MergeConflictHandler/logic/tryOpenMergeConflict";
import type MergeData from "@ext/git/actions/MergeConflictHandler/model/MergeData";
import checkConflict from "./checkConflict";

jest.mock("@core-ui/ApiServices/FetchService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: { fetch: jest.fn() },
}));
jest.mock("@ext/git/actions/MergeConflictHandler/logic/tryOpenMergeConflict", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: jest.fn(),
}));
jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: (key: string) => key,
}));

const fetchMock = jest.requireMock("@core-ui/ApiServices/FetchService").default.fetch as jest.Mock;

const answer = (mergeData: MergeData) => fetchMock.mockResolvedValue({ ok: true, json: async () => mergeData });

const check = () =>
	checkConflict({
		apiUrlCreator: { getMergeData: () => "/merge-data" } as never,
		isDocportal: false,
		isReadOnly: false,
	});

beforeEach(() => jest.clearAllMocks());

test("opens the merge editor for a conflict the merge editor is the way out of", async () => {
	answer({ mergeFiles: [{ path: "article.md" } as never], ok: false });

	await check();

	expect(tryOpenMergeConflict).toHaveBeenCalledTimes(1);
});

test("leaves a conflict the article shows itself to the article", async () => {
	answer({ deferred: true, mergeFiles: [], ok: false });

	await check();

	expect(tryOpenMergeConflict).not.toHaveBeenCalled();
});
