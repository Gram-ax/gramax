import { getExecutingEnvironment } from "@app/resolveModule/env";
import FetchService from "@core-ui/ApiServices/FetchService";
import {
	recheckAgentChatAvailability,
	setAgentChatHealthcheck,
	useAgentChatHealthcheckStore,
} from "@ext/agent/components/store/AgentChatHealthcheckStore";
import type { AiAgentModel } from "@ext/agent/llm";
import type { AiAgentHealthcheckVerdict } from "@ext/enterprise/EnterpriseApi";
import { act, renderHook } from "@testing-library/react";
import { useAgentChatHealthcheckRunner, useRunAgentChatHealthcheck } from "./useAgentChatHealthcheckRunner";
import { useAgentChatVisibility } from "./useAgentChatVisibility";

const model: AiAgentModel = {
	id: "model",
	name: "Model",
	title: "Model",
	type: "openai",
	reasoningPick: { available: false },
	protocol: "openai-responses",
};

let resolveHealthcheck: (verdict: AiAgentHealthcheckVerdict) => void;
const mockHealthcheckAiAgent = jest.fn(
	() =>
		new Promise<AiAgentHealthcheckVerdict>((resolve) => {
			resolveHealthcheck = resolve;
		}),
);
let mockModels: { models: AiAgentModel[]; modelPickAvailable: boolean } | null;

let mockEnterpriseConf: { gesUrl?: string; refreshInterval?: number } = { gesUrl: "https://ges.example" };

jest.mock("@app/resolveModule/env", () => ({
	...jest.requireActual("@app/resolveModule/env"),
	getExecutingEnvironment: jest.fn(() => "web"),
}));

jest.mock("@core-ui/hooks/usePlatform", () => ({
	usePlatform: () => ({ isWeb: false, isTauri: false }),
}));

jest.mock("@core-ui/ContextServices/PageDataContext", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: {
		get value() {
			return { conf: { enterprise: mockEnterpriseConf, enterpriseCloud: {} } };
		},
	},
}));

jest.mock("@core-ui/ContextServices/SourceDataService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: { value: [] },
}));

jest.mock("@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider", () => ({
	useApiUrlCreator: () => ({ getAgentDocportalHealthcheckUrl: () => new URL("https://portal.example/healthcheck") }),
}));

jest.mock("@core-ui/ApiServices/FetchService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: { fetch: jest.fn() },
}));

jest.mock("@ext/enterprise-cloud/GesCloudApi", () => ({
	GesCloudApi: jest.fn().mockImplementation(() => ({
		healthcheckAiAgent: () => new Promise(() => {}),
	})),
}));

jest.mock("@ext/enterprise/EnterpriseApi", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: jest.fn().mockImplementation(() => ({
		healthcheckAiAgent: mockHealthcheckAiAgent,
		listAiAgentModels: async () => mockModels,
	})),
}));

const GES_URL = "https://ges.example";

const healthcheckStatus = () => useAgentChatHealthcheckStore.getState().state.status;

const startGesHealthcheck = () => {
	const { result } = renderHook(() => useRunAgentChatHealthcheck());
	let done: Promise<void>;
	act(() => {
		done = result.current.runHealthcheck("enterprise");
	});
	return (verdict: AiAgentHealthcheckVerdict) =>
		act(async () => {
			resolveHealthcheck(verdict);
			await done;
		});
};

describe("useRunAgentChatHealthcheck", () => {
	beforeEach(() => {
		jest.mocked(getExecutingEnvironment).mockReturnValue("web");
		mockEnterpriseConf = { gesUrl: GES_URL };
		setAgentChatHealthcheck({ status: "idle" });
		mockModels = { models: [model], modelPickAvailable: true };
	});

	it("reports the GES agent as checking on its first healthcheck", async () => {
		const finish = startGesHealthcheck();
		expect(healthcheckStatus()).toBe("checking");

		await finish("available");
		expect(healthcheckStatus()).toBe("available");
	});

	it("keeps an available GES agent available while it is checked again", async () => {
		setAgentChatHealthcheck({ status: "available", target: "enterprise", gesUrl: GES_URL });

		const finish = startGesHealthcheck();
		expect(healthcheckStatus()).toBe("available");

		await finish("available");
		expect(healthcheckStatus()).toBe("available");
	});

	it("reports the GES agent unavailable once GES turns it off", async () => {
		setAgentChatHealthcheck({ status: "available", target: "enterprise", gesUrl: GES_URL });

		const finish = startGesHealthcheck();
		await finish("unavailable");

		expect(healthcheckStatus()).toBe("unavailable");
	});

	it("keeps an available GES agent available when its check fails to reach GES", async () => {
		setAgentChatHealthcheck({ status: "available", target: "enterprise", gesUrl: GES_URL, models: [model] });

		const finish = startGesHealthcheck();
		await finish("failed");

		expect(useAgentChatHealthcheckStore.getState().state).toEqual({
			status: "available",
			target: "enterprise",
			gesUrl: GES_URL,
			models: [model],
		});
	});

	it("keeps an available GES agent available when its models fail to load on a recheck", async () => {
		setAgentChatHealthcheck({ status: "available", target: "enterprise", gesUrl: GES_URL, models: [model] });
		mockModels = null;

		const finish = startGesHealthcheck();
		await finish("available");

		expect(healthcheckStatus()).toBe("available");
	});

	it("keeps an unavailable GES agent unavailable while it is checked again", async () => {
		setAgentChatHealthcheck({ status: "unavailable", target: "enterprise", gesUrl: GES_URL });

		const finish = startGesHealthcheck();
		expect(healthcheckStatus()).toBe("unavailable");

		await finish("unavailable");
		expect(healthcheckStatus()).toBe("unavailable");
	});

	it("reports an unavailable GES agent available once GES turns it on", async () => {
		setAgentChatHealthcheck({ status: "unavailable", target: "enterprise", gesUrl: GES_URL });

		const finish = startGesHealthcheck();
		await finish("available");

		expect(healthcheckStatus()).toBe("available");
	});

	it("reports the GES agent unavailable when its first check fails to reach GES", async () => {
		const finish = startGesHealthcheck();
		await finish("failed");

		expect(healthcheckStatus()).toBe("unavailable");
	});

	it("reports the GES agent as checking when the GES Cloud agent was available before the switch", () => {
		setAgentChatHealthcheck({ status: "available", target: "enterprise-cloud", models: [model] });

		startGesHealthcheck();

		expect(useAgentChatHealthcheckStore.getState().state).toEqual({
			status: "checking",
			target: "enterprise",
			gesUrl: GES_URL,
		});
	});

	it("does not keep the previous GES agent when the first check of another GES fails", async () => {
		setAgentChatHealthcheck({
			status: "available",
			target: "enterprise",
			gesUrl: "https://other-ges.example",
			models: [model],
		});

		const finish = startGesHealthcheck();
		expect(useAgentChatHealthcheckStore.getState().state).toEqual({
			status: "checking",
			target: "enterprise",
			gesUrl: GES_URL,
		});

		await finish("failed");
		expect(useAgentChatHealthcheckStore.getState().state).toEqual({
			status: "unavailable",
			target: "enterprise",
			gesUrl: GES_URL,
		});
	});

	it("drops a GES check result once a check of another GES has started", async () => {
		const finish = startGesHealthcheck();
		setAgentChatHealthcheck({ status: "checking", target: "enterprise", gesUrl: "https://other-ges.example" });

		await finish("available");

		expect(useAgentChatHealthcheckStore.getState().state).toEqual({
			status: "checking",
			target: "enterprise",
			gesUrl: "https://other-ges.example",
		});
	});

	it("still reports an available GES Cloud agent as checking while it is checked again", () => {
		setAgentChatHealthcheck({ status: "available", target: "enterprise-cloud" });
		const { result } = renderHook(() => useRunAgentChatHealthcheck());

		act(() => {
			void result.current.runHealthcheck("enterprise-cloud");
		});

		expect(healthcheckStatus()).toBe("checking");
	});

	it("keeps the Docportal agent enabled on a failed recheck and hides it after access is denied", async () => {
		setAgentChatHealthcheck({ status: "available", target: "docportal", docportalEnabled: true, models: [model] });
		jest.mocked(FetchService.fetch)
			.mockRejectedValueOnce(new Error("offline"))
			.mockResolvedValueOnce({ ok: false, status: 403 } as Awaited<ReturnType<typeof FetchService.fetch>>);
		const { result } = renderHook(() => useRunAgentChatHealthcheck());
		let done: Promise<void>;

		act(() => {
			done = result.current.runHealthcheck("docportal");
		});
		expect(useAgentChatHealthcheckStore.getState().state).toMatchObject({
			status: "checking",
			docportalEnabled: true,
		});
		await act(async () => done);
		expect(useAgentChatHealthcheckStore.getState().state).toMatchObject({
			status: "unavailable",
			docportalEnabled: true,
		});

		act(recheckAgentChatAvailability);
		expect(useAgentChatHealthcheckStore.getState().state).toMatchObject({ status: "idle", docportalEnabled: true });
		await act(async () => result.current.runHealthcheck("docportal"));
		expect(useAgentChatHealthcheckStore.getState().state).toMatchObject({
			status: "unavailable",
			docportalEnabled: false,
		});
	});
});

describe("useAgentChatHealthcheckRunner in Docportal", () => {
	const REFRESH_INTERVAL = 60 * 1000;

	const docportalResponse = (body: object, status = 200) =>
		({ ok: status >= 200 && status < 300, status, json: async () => body }) as Awaited<
			ReturnType<typeof FetchService.fetch>
		>;

	const setVisibility = (state: DocumentVisibilityState) => {
		Object.defineProperty(document, "visibilityState", { configurable: true, get: () => state });
		document.dispatchEvent(new Event("visibilitychange"));
	};

	beforeEach(() => {
		jest.useFakeTimers();
		jest.mocked(getExecutingEnvironment).mockReturnValue("docportal");
		mockEnterpriseConf = { gesUrl: GES_URL, refreshInterval: REFRESH_INTERVAL };
		jest.mocked(FetchService.fetch).mockReset();
		setAgentChatHealthcheck({ status: "idle" });
		setVisibility("visible");
	});

	afterEach(() => {
		setVisibility("visible");
		jest.useRealTimers();
	});

	it("hides the closed chat button once access is revoked after a successful check", async () => {
		jest.mocked(FetchService.fetch)
			.mockResolvedValueOnce(docportalResponse({ enabled: true, available: true, models: [model] }))
			.mockResolvedValueOnce(docportalResponse({}, 403));

		const { result } = renderHook(() => {
			useAgentChatHealthcheckRunner(false);
			return useAgentChatVisibility(false);
		});

		await act(async () => {});
		expect(result.current.showToggle).toBe(true);
		expect(FetchService.fetch).toHaveBeenCalledTimes(1);

		await act(async () => {
			jest.advanceTimersByTime(REFRESH_INTERVAL);
		});

		expect(FetchService.fetch).toHaveBeenCalledTimes(2);
		expect(useAgentChatHealthcheckStore.getState().state).toMatchObject({
			status: "unavailable",
			docportalEnabled: false,
		});
		expect(result.current.showToggle).toBe(false);
	});

	it("hides the closed chat button when returning to the tab after the agent is disabled", async () => {
		jest.mocked(FetchService.fetch)
			.mockResolvedValueOnce(docportalResponse({ enabled: true, available: true, models: [model] }))
			.mockResolvedValueOnce(docportalResponse({ enabled: false, available: false }));

		const { result } = renderHook(() => {
			useAgentChatHealthcheckRunner(false);
			return useAgentChatVisibility(false);
		});

		await act(async () => {});
		expect(result.current.showToggle).toBe(true);

		act(() => setVisibility("hidden"));
		await act(async () => {
			jest.advanceTimersByTime(REFRESH_INTERVAL * 2);
		});
		expect(FetchService.fetch).toHaveBeenCalledTimes(1);

		await act(async () => {
			setVisibility("visible");
		});

		expect(FetchService.fetch).toHaveBeenCalledTimes(2);
		expect(result.current.showToggle).toBe(false);
	});

	it("keeps the closed chat button visible when a periodic recheck fails temporarily", async () => {
		jest.mocked(FetchService.fetch)
			.mockResolvedValueOnce(docportalResponse({ enabled: true, available: true, models: [model] }))
			.mockRejectedValueOnce(new Error("offline"));

		const { result } = renderHook(() => {
			useAgentChatHealthcheckRunner(false);
			return useAgentChatVisibility(false);
		});

		await act(async () => {});
		expect(result.current.showToggle).toBe(true);

		await act(async () => {
			jest.advanceTimersByTime(REFRESH_INTERVAL);
		});

		expect(FetchService.fetch).toHaveBeenCalledTimes(2);
		expect(useAgentChatHealthcheckStore.getState().state).toMatchObject({
			status: "unavailable",
			docportalEnabled: true,
		});
		expect(result.current.showToggle).toBe(true);
	});

	it("does not run periodic rechecks while the Docportal chat is open", async () => {
		jest.mocked(FetchService.fetch).mockResolvedValue(
			docportalResponse({ enabled: true, available: true, models: [model] }),
		);

		renderHook(() => useAgentChatHealthcheckRunner(true));

		await act(async () => {});
		expect(FetchService.fetch).toHaveBeenCalledTimes(1);

		await act(async () => {
			jest.advanceTimersByTime(REFRESH_INTERVAL * 3);
		});

		expect(FetchService.fetch).toHaveBeenCalledTimes(1);
	});
});
