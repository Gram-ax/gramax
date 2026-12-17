import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import { GesCloudApi, type StaticSiteState } from "@ext/enterprise-cloud/GesCloudApi";
import ErrorConfirmService from "@ext/errorHandlers/client/ErrorConfirmService";
import { useCallback, useEffect, useMemo, useState } from "react";

const POLL_INTERVAL_MS = 3_000;

export type StaticSitesLoad =
	| { status: "loading" }
	| { status: "error" }
	| { status: "loaded"; sites: StaticSiteState[] };

/** The catalog's sites, re-read while a job of one runs: the server builds it whether the popover stays open or not. */
export const useStaticSites = (resourceId: string) => {
	const gesCloudUrl = PageDataContextService.value.conf.enterpriseCloud.url;
	const api = useMemo(() => new GesCloudApi(gesCloudUrl), [gesCloudUrl]);
	const [load, setLoad] = useState<StaticSitesLoad>({ status: "loading" });
	const [isRequesting, setIsRequesting] = useState(false);

	const reload = useCallback(async () => {
		try {
			setLoad({ status: "loaded", sites: await api.getStaticSites(resourceId) });
		} catch {
			setLoad({ status: "error" });
		}
	}, [api, resourceId]);

	useEffect(() => {
		void reload();
	}, [reload]);

	const hasActiveJob = load.status === "loaded" && load.sites.some((site) => site.activeBuild);
	useEffect(() => {
		if (!hasActiveJob) return;
		const timer = setInterval(() => void reload(), POLL_INTERVAL_MS);
		return () => clearInterval(timer);
	}, [hasActiveJob, reload]);

	const queueJob = useCallback(
		async (enqueue: () => Promise<unknown>) => {
			setIsRequesting(true);
			try {
				await enqueue();
				await reload();
			} catch (error) {
				ErrorConfirmService.notify(error);
			} finally {
				setIsRequesting(false);
			}
		},
		[reload],
	);

	const publish = useCallback(
		(scopePath: string, branch: string, searchIndexing: boolean) =>
			queueJob(() => api.buildStaticSite(resourceId, scopePath, branch, searchIndexing)),
		[api, queueJob, resourceId],
	);

	const setSearchIndexing = useCallback(
		(scopePath: string, searchIndexing: boolean) =>
			queueJob(() => api.setStaticSiteSearchIndexing(resourceId, scopePath, searchIndexing)),
		[api, queueJob, resourceId],
	);

	const unpublish = useCallback(
		(scopePath: string) => queueJob(() => api.unpublishStaticSite(resourceId, scopePath)),
		[api, queueJob, resourceId],
	);

	const cancelBuild = useCallback(
		(scopePath: string) => queueJob(() => api.cancelStaticSiteBuild(resourceId, scopePath)),
		[api, queueJob, resourceId],
	);

	return { load, isRequesting, publish, unpublish, cancelBuild, setSearchIndexing, reload };
};
