import Url from "@core-ui/ApiServices/Types/Url";
import { PluginManager } from "@plugins/core/PluginManager";
import { ServiceKey } from "@plugins/core/ServiceKey";
import { PluginStore } from "@plugins/store/PluginStore";
import getFetchSelf from "./getWebFetchService";

const mockApp = {};

jest.mock("@app/web/app", () => ({
	// biome-ignore lint/style/useNamingConvention: expected
	__esModule: true,
	default: async () => mockApp,
}));

jest.mock("@app/web/commands", () => ({
	// biome-ignore lint/style/useNamingConvention: expected
	__esModule: true,
	default: () => ({}),
}));

const fetchRoute = (pathname: string) => getFetchSelf()(Url.from({ pathname, query: { text: "hi" } }));

describe("getWebFetchService", () => {
	afterEach(() => {
		PluginStore.setState({ manager: null });
	});

	test("serves a route no command owns from the commands of the plugin manager in the store", async () => {
		const manager = new PluginManager();
		manager.container
			.get(ServiceKey.Commands)
			.register("demo", "demo/echo", async (args, ctx) => ({ args, app: (ctx as { app: unknown }).app }));
		PluginStore.setState({ manager });

		const response = await fetchRoute("/api/demo/echo");

		await expect(response.json()).resolves.toEqual({ args: { text: "hi" }, app: mockApp });
	});

	test("answers 404 for such a route when no plugin manager is loaded", async () => {
		const response = await fetchRoute("/api/demo/echo");

		expect(response.status).toBe(404);
	});
});
