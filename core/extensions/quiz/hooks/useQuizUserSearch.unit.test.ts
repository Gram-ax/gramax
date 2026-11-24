import FetchService from "@core-ui/ApiServices/FetchService";
import { clientCache } from "@core-ui/cache/ClientCache";
import { GesError } from "@ext/enterprise/errors/GesError";
import { renderHook } from "@testing-library/react";
import { searchQuizUsersCached, useQuizUserSearch } from "./useQuizUserSearch";

// biome-ignore lint/style/useNamingConvention: expected
jest.mock("@core-ui/ApiServices/FetchService", () => ({ __esModule: true, default: { fetch: jest.fn() } }));
jest.mock("@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider", () => {
	const creator = { searchQuizUsers: (query: string) => query };
	const getCreator = () => creator;
	return { useApiUrlCreator: getCreator, useGetApiUrlCreator: () => getCreator };
});

const answer = (users: unknown, ok = true, status = 200) => ({ ok, status, json: async () => users });

describe("searchQuizUsersCached", () => {
	beforeEach(() => clientCache.clear());

	test("same text up to case and spaces goes to GES once", async () => {
		const load = jest.fn(async () => [{ name: "Иванов Иван", email: "ivanov@rshb.ru" }]);
		await Promise.all([searchQuizUsersCached("", load), searchQuizUsersCached("", load)]);
		await searchQuizUsersCached("Ива", load);
		await searchQuizUsersCached("ива ", load);
		expect(load).toHaveBeenCalledTimes(2);
	});

	test("a failed search is asked again", async () => {
		const load = jest.fn().mockRejectedValueOnce(new Error("down")).mockResolvedValueOnce([]);
		await expect(searchQuizUsersCached("x", load)).rejects.toThrow("down");
		await expect(searchQuizUsersCached("x", load)).resolves.toEqual([]);
		expect(load).toHaveBeenCalledTimes(2);
	});

	test("a non-array answer is an error, not a cached value", async () => {
		const load = jest.fn().mockResolvedValueOnce(undefined).mockResolvedValueOnce([]);
		await expect(searchQuizUsersCached("y", load)).rejects.toThrow();
		await expect(searchQuizUsersCached("y", load)).resolves.toEqual([]);
	});
});

describe("useQuizUserSearch", () => {
	const fetchMock = FetchService.fetch as jest.Mock;

	beforeEach(() => {
		clientCache.clear();
		fetchMock.mockReset();
	});

	test("overlapping searches with different texts both resolve", async () => {
		let release!: () => void;
		const gate = new Promise<void>((resolve) => {
			release = resolve;
		});
		fetchMock.mockImplementation(async (query: string) => {
			if (query === "и") await gate;
			return answer([{ name: query, email: `${query}@rshb.ru` }]);
		});
		const { result } = renderHook(() => useQuizUserSearch());

		const first = result.current("и");
		const second = result.current("ив");
		release();

		await expect(first).resolves.toEqual([{ name: "и", email: "и@rshb.ru" }]);
		await expect(second).resolves.toEqual([{ name: "ив", email: "ив@rshb.ru" }]);
		expect(fetchMock).toHaveBeenCalledTimes(2);
		expect(fetchMock.mock.calls[0][4]).toBe(false);
	});

	test("a non-ok answer rejects and is not cached", async () => {
		fetchMock.mockResolvedValueOnce(answer({}, false, 500)).mockResolvedValueOnce(answer([]));
		const { result } = renderHook(() => useQuizUserSearch());

		await expect(result.current("z")).rejects.toEqual(new GesError("unavailable"));
		await expect(result.current("z")).resolves.toEqual([]);
	});
});
