import Url from "@core-ui/ApiServices/Types/Url";
import ErrorConfirmService from "@ext/errorHandlers/client/ErrorConfirmService";
import { act, renderHook, waitFor } from "@testing-library/react";
import { type UseApiOptions, useApi } from "./useApi";

type FakeResponse = { ok: boolean; status: number; json: () => Promise<unknown> };
let mockResponse: () => FakeResponse;
let mockLatency = 0;

jest.mock("@app/resolveModule/frontend", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: () => async () => {
		// A real request answers in a later task, after React has rendered the loading state.
		if (mockLatency) await new Promise((resolve) => setTimeout(resolve, mockLatency));
		return mockResponse();
	},
}));
jest.mock("@ext/errorHandlers/client/ErrorConfirmService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: { notify: jest.fn() },
}));
jest.mock("@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider", () => {
	const apiUrlCreator = {};
	const getCreator = () => apiUrlCreator;
	return { useApiUrlCreator: getCreator, useGetApiUrlCreator: () => getCreator };
});

const answer = (status: number, message: string) => (): FakeResponse => ({
	ok: status < 300,
	status,
	json: async () => ({ message }),
});

const request = async (opts: UseApiOptions) => {
	const { result } = renderHook(() => useApi({ url: Url.fromBasePath("/api/catalog/getProps", ""), opts }));
	await act(async () => {
		await result.current.call();
	});
	return result.current;
};

describe("useApi, a request refused by the server", () => {
	beforeEach(() => {
		(ErrorConfirmService.notify as jest.Mock).mockClear();
	});

	test.each([
		[401, "Sign in to do this"],
		[403, "You don't have permission to do this"],
	])("stays silent for a background read (%s)", async (status, message) => {
		mockResponse = answer(status, message);

		const { error } = await request({ background: true });

		expect(ErrorConfirmService.notify).not.toHaveBeenCalled();
		expect(error).toMatchObject({ message });
	});

	test("tells the user why when the user asked for it", async () => {
		mockResponse = answer(403, "You don't have permission to do this");

		await request({});

		expect(ErrorConfirmService.notify).toHaveBeenCalledWith(
			expect.objectContaining({ message: "You don't have permission to do this" }),
		);
	});

	test("still reports a failure of a background read", async () => {
		mockResponse = answer(500, "Something went wrong");

		await request({ background: true });

		expect(ErrorConfirmService.notify).toHaveBeenCalledWith(
			expect.objectContaining({ message: "Something went wrong" }),
		);
	});
});

describe("useApi, a read asked for again as soon as the last one ended", () => {
	test("is sent, not dropped as a read still in flight", async () => {
		let answered = 0;
		mockLatency = 10;
		mockResponse = () => {
			answered++;
			return { ok: true, status: 200, json: async () => answered };
		};
		const { result } = renderHook(() => useApi<number>({ url: Url.fromBasePath("/api/catalog/getProps", "") }));

		// As in the browser: React renders on its scheduler, after the awaiting caller has gone on.
		const actEnvironment = Reflect.get(globalThis, "IS_REACT_ACT_ENVIRONMENT");
		Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", false);
		try {
			await result.current.call();
			await result.current.call();
		} finally {
			Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", actEnvironment);
			mockLatency = 0;
		}

		expect(answered).toBe(2);
		await waitFor(() => expect(result.current.data).toBe(2));
	});
});
