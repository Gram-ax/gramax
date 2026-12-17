import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import { GesCloudApi, type StaticSiteEventRecord } from "@ext/enterprise-cloud/GesCloudApi";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

type StaticSiteHistoryLoad =
	| { status: "idle" }
	| { status: "loading" }
	| { status: "error" }
	| { status: "loaded"; events: StaticSiteEventRecord[] };

/** Loads hosting events on demand when the history dropdown opens. */
export const useStaticSiteHistory = (resourceId: string, scopePath: string, open: boolean) => {
	const gesCloudUrl = PageDataContextService.value.conf.enterpriseCloud.url;
	const api = useMemo(() => new GesCloudApi(gesCloudUrl), [gesCloudUrl]);
	const [load, setLoad] = useState<StaticSiteHistoryLoad>({ status: "idle" });
	const requestIdRef = useRef(0);

	const reload = useCallback(async () => {
		const requestId = ++requestIdRef.current;
		setLoad({ status: "loading" });
		try {
			const events = await api.getStaticSiteEvents(resourceId, scopePath);
			if (requestIdRef.current !== requestId) return;
			setLoad({ status: "loaded", events });
		} catch {
			if (requestIdRef.current !== requestId) return;
			setLoad({ status: "error" });
		}
	}, [api, resourceId, scopePath]);

	useEffect(() => {
		if (!open) return;
		void reload();
	}, [open, reload]);

	return { load, reload };
};
