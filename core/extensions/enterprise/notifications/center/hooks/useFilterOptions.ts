import { useNotificationCenterStore } from "@ext/enterprise/notifications/center/stores/NotificationCenterStore";
import type { NotificationsFilterOptions } from "@ext/enterprise/notifications/center/types";
import type { ChecklistOption } from "@ext/review/components/Filters/ChecklistFilter";
import { useEffect, useState } from "react";

interface FilterChecklists {
	loading: boolean;
	catalogs: ChecklistOption[];
	actors: ChecklistOption[];
}

const LOADING: FilterChecklists = { loading: true, catalogs: [], actors: [] };

const toChecklists = (options: NotificationsFilterOptions | null): FilterChecklists => ({
	loading: false,
	catalogs: (options?.catalogs ?? []).map(({ resourceId, title }) => ({ id: resourceId, name: title })),
	actors: (options?.actors ?? []).map(({ mail, name }) => ({ id: mail, name })),
});

export const useFilterOptions = () => {
	const client = useNotificationCenterStore((s) => s.client);
	const [options, setOptions] = useState(LOADING);

	useEffect(() => {
		if (!client) return;
		let current = true;
		void client.filterOptions().then((loaded) => current && setOptions(toChecklists(loaded)));
		return () => {
			current = false;
		};
	}, [client]);

	return options;
};
