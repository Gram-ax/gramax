import FetchService from "@core-ui/ApiServices/FetchService";
import { createWorkspaceToolsApi } from "./workspaceToolsApi";

const mockNotify = jest.fn();

jest.mock("@ext/errorHandlers/client/ErrorConfirmService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: { notify: (error: unknown) => mockNotify(error) },
}));
jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: (key: string) => key,
}));
jest.mock("@core-ui/ApiServices/FetchService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: { fetch: jest.fn() },
}));

const fetchMock = FetchService.fetch as jest.Mock;
const api = createWorkspaceToolsApi("");
const notifyArg = () => fetchMock.mock.calls.at(-1)[4];

describe("a workspace tools request", () => {
	beforeEach(() => {
		fetchMock.mockReset();
		mockNotify.mockReset();
	});

	test("that fails carries no value, so no stand-in state replaces the real one", async () => {
		fetchMock.mockResolvedValue({ ok: false, status: 500 });

		expect(await api.getState()).toEqual({ ok: false });
		expect(await api.ensure()).toEqual({ ok: false });
	});

	test("passes a genuine answer through, a disabled feature included", async () => {
		fetchMock.mockResolvedValue({ ok: true, json: async () => ({ enabled: false }) });

		expect(await api.getState()).toEqual({ ok: true, value: { enabled: false } });
	});

	test("reports a failure to the user when the user asked, and stays quiet in the background", async () => {
		fetchMock.mockResolvedValue({ ok: false, status: 500 });

		await api.reload();
		expect(notifyArg()).toBe(true);
		await api.ensure();
		expect(notifyArg()).toBe(true);
		await api.getState();
		expect(notifyArg()).toBe(false);
	});

	test("that never got an answer reports the standard network failure, not the transport's words", async () => {
		fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));

		expect(await api.getLink("fragment", "x")).toEqual({ ok: false });
		expect(mockNotify).toHaveBeenCalledTimes(1);
		expect(mockNotify.mock.calls[0][0].message).toBe("network.error.body");
		expect(mockNotify.mock.calls[0][0].title).toBe("network.error.title");
	});

	test("ensure nobody asked for stays quiet", async () => {
		fetchMock.mockResolvedValue({ ok: false, status: 500 });

		await api.ensure(true);
		expect(notifyArg()).toBe(false);
		fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
		await api.ensure(true);
		expect(mockNotify).not.toHaveBeenCalled();
	});

	test("whose answer cannot be read reports a failed command, not a lost connection", async () => {
		fetchMock.mockResolvedValue({
			ok: true,
			json: async () => {
				throw new SyntaxError("Unexpected token <");
			},
		});

		expect(await api.getLink("fragment", "x")).toEqual({ ok: false });
		expect(mockNotify).toHaveBeenCalledTimes(1);
		expect(mockNotify.mock.calls[0][0].message).toBe("app.error.command-failed.body");
	});
});
