import type { ResourcesSettings } from "@ext/enterprise/components/admin/settings/resources/types/ResourcesComponent";
import { useEffect, useState } from "react";

/** The workspace resources the user configures, loaded once when `isNeeded`; `null` until they arrive, `[]` on failure. */
export const useConfigurableResources = (
	isNeeded: boolean,
	loadConfigurableResources?: () => Promise<ResourcesSettings[]>,
): ResourcesSettings[] | null => {
	const [configurableResources, setConfigurableResources] = useState<ResourcesSettings[] | null>(null);
	const isResourcesLoadNeeded = isNeeded && configurableResources === null;
	useEffect(() => {
		if (!isResourcesLoadNeeded || !loadConfigurableResources) return;
		let active = true;
		void loadConfigurableResources().then(
			(resources) => active && setConfigurableResources(resources),
			() => active && setConfigurableResources([]),
		);
		return () => {
			active = false;
		};
	}, [isResourcesLoadNeeded, loadConfigurableResources]);

	return configurableResources;
};
