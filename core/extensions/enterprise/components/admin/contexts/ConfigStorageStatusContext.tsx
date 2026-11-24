import type EnterpriseService from "@ext/enterprise/EnterpriseService";
import type { ConfigStorageStatus } from "@ext/enterprise/EnterpriseService";
import t from "@ext/localization/locale/translate";
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from "react";

export const CONFIG_STORAGE_STATUS_POLL_MS = 10_000;

type ConfigStorageStatusContextType = {
	/** Set while GES cannot reach its settings storage: the settings shown still apply, but none can be saved. */
	unavailableSince: Date | null;
	recheck: () => void;
};

const ConfigStorageStatusContext = createContext<ConfigStorageStatusContextType>({
	unavailableSince: null,
	recheck: () => {},
});

export const useConfigStorageStatus = () => useContext(ConfigStorageStatusContext);

/** Controls that change the settings at once are locked while the storage is down, with a hint why. */
export const useSettingsWriteLock = (): { locked: boolean; hint: string | undefined } => {
	const { unavailableSince } = useConfigStorageStatus();
	return unavailableSince
		? { locked: true, hint: t("enterprise.admin.storage-locked") }
		: { locked: false, hint: undefined };
};

const toUnavailableSince = (status: ConfigStorageStatus): Date | null =>
	status.available || !status.unavailableSince ? null : new Date(status.unavailableSince);

const useConfigStorageStatusPolling = (enterpriseService: EnterpriseService, token: string) => {
	const [unavailableSince, setUnavailableSince] = useState<Date | null>(null);

	const recheck = useCallback(() => {
		enterpriseService.getConfigStorageStatus(token).then(
			(status) => setUnavailableSince(toUnavailableSince(status)),
			// A status GES did not answer leaves the banner as it was: the admin shows its own connection errors.
			() => {},
		);
	}, [enterpriseService, token]);

	useEffect(() => {
		recheck();
		const timer = setInterval(recheck, CONFIG_STORAGE_STATUS_POLL_MS);
		return () => clearInterval(timer);
	}, [recheck]);

	return useMemo(() => ({ unavailableSince, recheck }), [unavailableSince, recheck]);
};

interface ConfigStorageStatusProviderProps {
	enterpriseService: EnterpriseService;
	token: string;
	children: ReactNode;
}

export const ConfigStorageStatusProvider = ({
	enterpriseService,
	token,
	children,
}: ConfigStorageStatusProviderProps) => (
	<ConfigStorageStatusContext.Provider value={useConfigStorageStatusPolling(enterpriseService, token)}>
		{children}
	</ConfigStorageStatusContext.Provider>
);
