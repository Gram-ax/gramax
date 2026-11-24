import type { AccessSave } from "@ext/enterprise/components/admin/settings/members/model/AccessSave";
import type EnterpriseService from "@ext/enterprise/EnterpriseService";
import { GesError } from "@ext/enterprise/errors/GesError";
import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { useStorageAwareUpdaters } from "../../hooks/useStorageAwareUpdaters";
import {
	CONFIG_STORAGE_STATUS_POLL_MS,
	ConfigStorageStatusProvider,
	useConfigStorageStatus,
	useSettingsWriteLock,
} from "../ConfigStorageStatusContext";

const SINCE = "2026-10-14T11:05:00.000Z";

const groupDeletion: AccessSave = {
	resources: { upserts: [], deletes: [] },
	groups: { upserts: [], renames: [], deletes: ["team"], archives: [] },
	users: { deletes: [] },
};

const service = (...statuses: { available: boolean; unavailableSince: string | null }[]) => {
	const getConfigStorageStatus = jest.fn();
	for (const status of statuses) getConfigStorageStatus.mockResolvedValueOnce(status);
	getConfigStorageStatus.mockResolvedValue(statuses.at(-1));
	return { getConfigStorageStatus } as unknown as EnterpriseService & { getConfigStorageStatus: jest.Mock };
};

const wrapperFor =
	(enterpriseService: EnterpriseService) =>
	({ children }: { children: ReactNode }) => (
		<ConfigStorageStatusProvider enterpriseService={enterpriseService} token="token">
			{children}
		</ConfigStorageStatusProvider>
	);

const flush = () => act(async () => {});

describe("ConfigStorageStatusProvider", () => {
	beforeEach(() => jest.useFakeTimers());
	afterEach(() => jest.useRealTimers());

	it("shows an outage the status reports, and drops it once the storage is back", async () => {
		const enterpriseService = service(
			{ available: false, unavailableSince: SINCE },
			{ available: true, unavailableSince: null },
		);
		const { result } = renderHook(() => useConfigStorageStatus(), { wrapper: wrapperFor(enterpriseService) });
		await flush();

		expect(result.current.unavailableSince).toEqual(new Date(SINCE));

		await act(async () => {
			jest.advanceTimersByTime(CONFIG_STORAGE_STATUS_POLL_MS);
		});

		expect(result.current.unavailableSince).toBeNull();
		expect(enterpriseService.getConfigStorageStatus).toHaveBeenCalledTimes(2);
	});

	it("locks the controls that change the settings while the storage is down, and says why", async () => {
		const enterpriseService = service(
			{ available: false, unavailableSince: SINCE },
			{ available: true, unavailableSince: null },
		);
		const { result } = renderHook(() => useSettingsWriteLock(), { wrapper: wrapperFor(enterpriseService) });
		await flush();

		expect(result.current.locked).toBe(true);
		expect(result.current.hint).toEqual(expect.any(String));

		await act(async () => {
			jest.advanceTimersByTime(CONFIG_STORAGE_STATUS_POLL_MS);
		});

		expect(result.current).toEqual({ locked: false, hint: undefined });
	});

	it("checks the status at once when a save is refused by the storage", async () => {
		const enterpriseService = service(
			{ available: true, unavailableSince: null },
			{ available: false, unavailableSince: SINCE },
		);
		const refused = jest.fn().mockRejectedValue(new GesError("config-storage-unavailable"));
		const { result } = renderHook(
			() => ({
				status: useConfigStorageStatus(),
				updaters: useStorageAwareUpdaters({ update: refused, saveAccess: refused }),
			}),
			{ wrapper: wrapperFor(enterpriseService) },
		);
		await flush();
		expect(result.current.status.unavailableSince).toBeNull();

		await act(async () => {
			await expect(result.current.updaters.saveAccess(groupDeletion)).rejects.toBeInstanceOf(GesError);
		});

		expect(result.current.status.unavailableSince).toEqual(new Date(SINCE));
		expect(enterpriseService.getConfigStorageStatus).toHaveBeenCalledTimes(2);
	});

	it("does not check the status for any other failed save", async () => {
		const enterpriseService = service({ available: true, unavailableSince: null });
		const failed = jest.fn().mockRejectedValue(new GesError("invalid"));
		const { result } = renderHook(() => useStorageAwareUpdaters({ update: failed, saveAccess: failed }), {
			wrapper: wrapperFor(enterpriseService),
		});
		await flush();

		await act(async () => {
			await expect(result.current.saveAccess(groupDeletion)).rejects.toBeInstanceOf(GesError);
		});

		expect(enterpriseService.getConfigStorageStatus).toHaveBeenCalledTimes(1);
	});
});
