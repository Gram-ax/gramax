import EnterpriseApi from "@ext/enterprise/EnterpriseApi";
import { useEffect, useMemo, useState } from "react";

const CACHE_TTL_MS = 10 * 60 * 1000;
type CacheEntry = { createdAt: number; value: Promise<boolean | null> };
const checksByCredentials = new Map<string, CacheEntry>();

const checkShareNotificationsEnabled = (api: EnterpriseApi, gesUrl: string, token: string): Promise<boolean | null> => {
	const key = `${gesUrl}\n${token}`;
	const cached = checksByCredentials.get(key);
	if (cached && Date.now() - cached.createdAt < CACHE_TTL_MS) return cached.value;

	const value = api.checkShareNotificationsEnabled(token).then((result) => {
		if (result === null && checksByCredentials.get(key)?.value === value) checksByCredentials.delete(key);
		return result;
	});
	checksByCredentials.set(key, { createdAt: Date.now(), value });
	return value;
};

export const useCheckShareNotificationsEnabled = ({
	enabled,
	gesUrl,
	token,
}: {
	enabled: boolean;
	gesUrl?: string;
	token?: string;
}) => {
	const api = useMemo(() => (gesUrl ? new EnterpriseApi(gesUrl) : null), [gesUrl]);
	const credentialsKey = gesUrl && token ? `${gesUrl}\n${token}` : null;
	const [check, setCheck] = useState<{ credentialsKey: string; notificationsEnabled: boolean | null } | null>(null);

	useEffect(() => {
		if (!enabled || !api || !gesUrl || !token || !credentialsKey) return;

		let active = true;
		void checkShareNotificationsEnabled(api, gesUrl, token).then((result) => {
			if (active) setCheck({ credentialsKey, notificationsEnabled: result });
		});
		return () => {
			active = false;
		};
	}, [api, credentialsKey, enabled, gesUrl, token]);

	const currentCheck = check?.credentialsKey === credentialsKey ? check : null;
	return {
		isPending: Boolean(enabled && api && credentialsKey && !currentCheck),
		notificationsEnabled: currentCheck?.notificationsEnabled ?? null,
	};
};
