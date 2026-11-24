import { renderHook } from "@testing-library/react";
import { AppSettings } from "../levels/app-settings";
import { cachedSettingsStore } from "./cachedSettingsStore";
import { useResetSettings } from "./hooks";
import { extractDefaults } from "./schemaUtils";

jest.mock("@core-ui/PlatformService", () => ({
	PlatformServiceNew: { isDocPortal: true, isHostedSsr: true, isStatic: false, isWeb: false, isDesktop: false },
}));

jest.mock("@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider", () => {
	const creator = null;
	const getCreator = () => creator;
	return { useApiUrlCreator: getCreator, useGetApiUrlCreator: () => getCreator };
});

const KEY = "contentCompare.collapseThreshold";

describe("hosted settings", () => {
	beforeEach(() => {
		cachedSettingsStore.setState({
			values: extractDefaults(AppSettings),
			appValues: extractDefaults(AppSettings),
			fixed: {},
		});
	});

	it("persists the app-level projection next to the effective one", () => {
		cachedSettingsStore.getState().setManyApp({ [KEY]: 0.8 });
		cachedSettingsStore.getState().setMany({ [KEY]: 0.8 });

		const persisted = cachedSettingsStore.persist.getOptions().partialize?.(cachedSettingsStore.getState()) as {
			values: { contentCompare: { collapseThreshold: number } };
			appValues: { contentCompare: { collapseThreshold: number } };
		};

		expect(persisted.values.contentCompare.collapseThreshold).toBe(0.8);
		expect(persisted.appValues.contentCompare.collapseThreshold).toBe(0.8);
	});

	it("keeps the DocPortal cookie to the SSR paths and the full blob in localStorage", () => {
		cachedSettingsStore.getState().setManyApp({ [KEY]: 0.8 });
		cachedSettingsStore.getState().setMany({ [KEY]: 0.8 });

		const cookie = decodeURIComponent(document.cookie.match(/app-settings-cache=([^;]*)/)?.[1] ?? "");
		const cookieState = JSON.parse(cookie).state;
		expect(cookieState.appValues).toBeUndefined();
		expect(cookieState.values.contentCompare).toBeUndefined();
		expect(cookieState.values.general.theme).toBeDefined();

		const local = JSON.parse(localStorage.getItem("app-settings-cache") ?? "{}").state;
		expect(local.appValues.contentCompare.collapseThreshold).toBe(0.8);
		expect(local.values.contentCompare.collapseThreshold).toBe(0.8);
	});

	it("persists both projections on Static as well", () => {
		const platform = jest.requireMock("@core-ui/PlatformService").PlatformServiceNew;
		platform.isDocPortal = false;
		platform.isStatic = true;
		cachedSettingsStore.getState().setManyApp({ [KEY]: 0.8 });
		cachedSettingsStore.getState().setMany({ [KEY]: 0.8 });

		const persisted = cachedSettingsStore.persist.getOptions().partialize?.(cachedSettingsStore.getState()) as {
			appValues?: { contentCompare: { collapseThreshold: number } };
		};

		expect(persisted.appValues?.contentCompare.collapseThreshold).toBe(0.8);
		platform.isDocPortal = true;
		platform.isStatic = false;
	});

	it("resets a client override to the default without a server", async () => {
		cachedSettingsStore.getState().setManyApp({ [KEY]: 0.8 });
		cachedSettingsStore.getState().setMany({ [KEY]: 0.8 });

		const { result } = renderHook(() => useResetSettings("app"));
		await result.current([KEY]);

		expect(cachedSettingsStore.getState().appValues.contentCompare.collapseThreshold).toBe(0.5);
		expect(cachedSettingsStore.getState().values.contentCompare.collapseThreshold).toBe(0.5);
	});
});
