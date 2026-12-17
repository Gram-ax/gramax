import type { GesErrorCode } from "@ext/enterprise/errors/GesError";
import { type Settings, type TabKey, tabKeys } from "@ext/enterprise/types/EnterpriseAdmin";
import { act, renderHook } from "@testing-library/react";
import { useState } from "react";
import { useConfigLoaders } from "../useConfigLoaders";

jest.mock("@ext/enterprise/components/admin/settings/metrics/filters", () => ({ loadMetricsFilters: jest.fn() }));
jest.mock("@ext/enterprise/components/admin/settings/metrics/utils", () => ({ PAGE_SIZE: 50 }));

const tabMap = <T>(value: T) => Object.fromEntries(tabKeys.map((tab) => [tab, value])) as Record<TabKey, T>;

const useMailLoader = (getConfig: jest.Mock) => {
	const [settings, setSettings] = useState<Partial<Settings>>({});
	const [initialLoading, setInitialLoading] = useState(tabMap(true));
	const [refreshing, setRefreshing] = useState(tabMap(false));
	const [errors, setTabErrors] = useState(tabMap<GesErrorCode | null>(null));
	const { ensureLoaded } = useConfigLoaders({
		settings,
		setSettings,
		setInitialLoading,
		setRefreshing,
		setTabErrors,
		enterpriseService: { getConfig } as never,
		token: "token",
	});
	return { settings, initialLoading, refreshing, errors, ensureLoaded };
};

test.each([false, 0, null])("loads %p as a completed snapshot and retains it on 304", async (value) => {
	const getConfig = jest.fn().mockResolvedValueOnce({ data: value, etag: "version-1", notModified: false });
	const { result } = renderHook(() => useMailLoader(getConfig));
	await act(() => result.current.ensureLoaded("mail"));
	expect(result.current.settings.mail).toBe(value);
	expect(result.current.initialLoading.mail).toBe(false);
	expect(result.current.errors.mail).toBeNull();
	let finish: (value: unknown) => void;
	getConfig.mockImplementationOnce(
		() =>
			new Promise((resolve) => {
				finish = resolve;
			}),
	);
	let refreshing: Promise<void>;
	act(() => {
		refreshing = result.current.ensureLoaded("mail");
	});
	expect(result.current.initialLoading.mail).toBe(false);
	expect(result.current.refreshing.mail).toBe(true);
	expect(getConfig).toHaveBeenLastCalledWith("mail", "token", "version-1");
	await act(async () => {
		finish({ data: null, etag: "version-1", notModified: true });
		await refreshing;
	});
	expect(result.current.settings.mail).toBe(value);
	expect(result.current.refreshing.mail).toBe(false);
});

test.each([false, 0])("replaces an older valid snapshot with %p and can load repaired settings", async (value) => {
	const valid = {
		sender: "sender@example.com",
		smtp: { host: "smtp.example.com", port: 587, user: "", password: "" },
	};
	const getConfig = jest
		.fn()
		.mockResolvedValueOnce({ data: valid, etag: "before", notModified: false })
		.mockResolvedValueOnce({ data: value, etag: "broken", notModified: false })
		.mockResolvedValueOnce({ data: valid, etag: "repaired", notModified: false });
	const { result } = renderHook(() => useMailLoader(getConfig));
	await act(() => result.current.ensureLoaded("mail"));
	expect(result.current.settings.mail).toEqual(valid);
	await act(() => result.current.ensureLoaded("mail", true));
	expect(result.current.settings.mail).toBe(value);
	await act(() => result.current.ensureLoaded("mail", true));
	expect(result.current.settings.mail).toEqual(valid);
	expect(result.current.initialLoading.mail).toBe(false);
});
