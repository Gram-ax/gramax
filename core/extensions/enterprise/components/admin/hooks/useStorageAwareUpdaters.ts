import { useConfigStorageStatus } from "@ext/enterprise/components/admin/contexts/ConfigStorageStatusContext";
import type { useConfigUpdaters } from "@ext/enterprise/components/admin/hooks/useConfigUpdaters";
import { toGesErrorCode } from "@ext/enterprise/errors/GesError";
import { useMemo } from "react";

type ConfigUpdaters = ReturnType<typeof useConfigUpdaters>;

/** A save the settings storage refused shows the outage at once, without waiting for the next status poll. */
export const useStorageAwareUpdaters = ({ update, saveAccess }: ConfigUpdaters): ConfigUpdaters => {
	const { recheck } = useConfigStorageStatus();
	return useMemo(() => {
		const aware =
			<A extends unknown[], R>(save: (...args: A) => Promise<R>) =>
			async (...args: A): Promise<R> => {
				try {
					return await save(...args);
				} catch (error) {
					if (toGesErrorCode(error) === "config-storage-unavailable") recheck();
					throw error;
				}
			};
		return {
			update: aware(update) as ConfigUpdaters["update"],
			saveAccess: aware(saveAccess),
		};
	}, [update, saveAccess, recheck]);
};
