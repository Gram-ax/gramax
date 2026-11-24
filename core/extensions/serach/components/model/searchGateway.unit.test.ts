import type ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import Url from "@core-ui/ApiServices/Types/Url";
import ErrorConfirmService from "@ext/errorHandlers/client/ErrorConfirmService";
import { createSearchGateway } from "./searchGateway";

jest.mock("@app/resolveModule/frontend", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: () => async () => ({
		ok: false,
		status: 502,
		json: async () => {
			throw new SyntaxError("Unexpected token '<'");
		},
	}),
}));
jest.mock("@ext/errorHandlers/client/ErrorConfirmService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: { notify: jest.fn() },
}));

const apiUrlCreator = {
	getIndexingProgressUrl: () => Url.fromBasePath("/api/search/getIndexingProgress", ""),
} as unknown as ApiUrlCreator;

describe("searchGateway.indexingProgress", () => {
	test("a failed progress request shows no error dialog", async () => {
		const stream = await createSearchGateway(apiUrlCreator).indexingProgress(
			"without",
			new AbortController().signal,
		);

		expect(stream).toBeUndefined();
		expect(ErrorConfirmService.notify).not.toHaveBeenCalled();
	});
});
