import ErrorConfirmService from "@ext/errorHandlers/client/ErrorConfirmService";
import FetchService from "./FetchService";
import Url from "./Types/Url";

let mockStatus = 200;

jest.mock("@app/resolveModule/frontend", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: () => async () => ({
		ok: mockStatus < 300,
		status: mockStatus,
		json: async () => ({ message: "refused" }),
	}),
}));
jest.mock("@ext/errorHandlers/client/ErrorConfirmService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: { notify: jest.fn() },
}));

const url = Url.fromBasePath("/api/catalog/logo/exist", "", { catalogName: "secret" });

describe("FetchService", () => {
	beforeEach(() => {
		(ErrorConfirmService.notify as jest.Mock).mockClear();
	});

	test.each([401, 403])("keeps a refused background read silent (%s)", async (status) => {
		mockStatus = status;

		const res = await FetchService.fetchInBackground(url);

		expect(res.status).toBe(status);
		expect(ErrorConfirmService.notify).not.toHaveBeenCalled();
	});

	test("still reports a background read that failed", async () => {
		mockStatus = 500;

		await FetchService.fetchInBackground(url);

		expect(ErrorConfirmService.notify).toHaveBeenCalledTimes(1);
	});

	test("reports a refusal of a request the user made", async () => {
		mockStatus = 403;

		await FetchService.fetch(url);

		expect(ErrorConfirmService.notify).toHaveBeenCalledWith({ message: "refused" });
	});
});
