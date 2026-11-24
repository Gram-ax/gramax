import {
	setAgentChatHealthcheck,
	useAgentChatHealthcheckStore,
} from "@ext/agent/components/store/AgentChatHealthcheckStore";
import type { AiAgentModel } from "@ext/agent/llm";
import type { AiAgentHealthcheckVerdict } from "@ext/enterprise/EnterpriseApi";
import { act, renderHook } from "@testing-library/react";
import { useRunAgentChatHealthcheck } from "./useAgentChatHealthcheckRunner";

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

jest.mock("@core-ui/ContextServices/PageDataContext", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: { value: { conf: { enterprise: { gesUrl: "https://ges.example" }, enterpriseCloud: {} } } },
}));

jest.mock("@core-ui/ContextServices/SourceDataService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: { value: [] },
}));

jest.mock("@core-ui/ContextServices/ApiUrlCreator", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: { value: {} },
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
});
