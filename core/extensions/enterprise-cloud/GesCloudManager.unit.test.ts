/**
 * @jest-environment node
 */
import type YamlFileConfig from "@core/utils/YamlFileConfig";
import type { AppConfigWithGesCloud } from "@ext/enterprise-cloud/config/AppConfigWithGesCloud";
import { GesCloudApi } from "./GesCloudApi";
import { GesCloudManager } from "./GesCloudManager";

jest.mock("@app/resolveModule/env", () => ({
	...jest.requireActual("@app/resolveModule/env"),
	getExecutingEnvironment: jest.fn(() => "tauri"),
}));

const DEFAULT_URL = "https://cloud.gram.ax";
const RETRY_MS = 5 * 60_000;

const createStoredConfig = () => {
	let stored: AppConfigWithGesCloud = { cloud: {} };
	return {
		inner: () => stored,
		set: (key: "cloud", value: AppConfigWithGesCloud["cloud"]) => {
			stored = { ...stored, [key]: value };
		},
		save: jest.fn(async () => {}),
	} as unknown as YamlFileConfig<AppConfigWithGesCloud>;
};

const flushPromises = () => new Promise((resolve) => setImmediate(resolve));

describe("GesCloudManager on desktop", () => {
	afterEach(() => jest.restoreAllMocks());

	it("returns the stored config without waiting for the cloud instance lookup", async () => {
		jest.spyOn(GesCloudApi, "getCloudInstanceUrl").mockReturnValue(new Promise(() => {}));
		const manager = new GesCloudManager({ url: DEFAULT_URL, enabled: true }, createStoredConfig());

		await expect(manager.getConfig()).resolves.toEqual({ url: DEFAULT_URL, enabled: true });
	});

	it("does not repeat a failed lookup on every call until the retry interval passes", async () => {
		const lookup = jest.spyOn(GesCloudApi, "getCloudInstanceUrl").mockResolvedValue(undefined);
		const now = jest.spyOn(Date, "now").mockReturnValue(0);
		const manager = new GesCloudManager({ url: DEFAULT_URL }, createStoredConfig());

		await manager.getConfig();
		await flushPromises();
		await manager.getConfig();
		await flushPromises();
		expect(lookup).toHaveBeenCalledTimes(1);

		now.mockReturnValue(RETRY_MS);
		await manager.getConfig();
		await flushPromises();
		expect(lookup).toHaveBeenCalledTimes(2);
	});

	it("saves the cloud URL moved to another domain once the lookup resolves", async () => {
		const lookup = jest.spyOn(GesCloudApi, "getCloudInstanceUrl").mockResolvedValue("https://cloud.gramax.ru");
		const storedConfig = createStoredConfig();
		const manager = new GesCloudManager({ url: DEFAULT_URL }, storedConfig);

		await manager.getConfig();
		await flushPromises();

		expect(storedConfig.save).toHaveBeenCalledTimes(1);
		await expect(manager.getConfig()).resolves.toEqual({ url: "https://cloud.gramax.ru" });
		await flushPromises();
		expect(lookup).toHaveBeenCalledTimes(1);
	});
});
