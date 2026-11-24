import type { SyncCounts } from "@app/commands/storage/getAllSyncCount";
import type ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import FetchService from "@core-ui/ApiServices/FetchService";
import AppBusy from "@core-ui/AppBusy";
import CatalogFetchTimersService from "@core-ui/ContextServices/CatalogFetchTimers";
import GitIndexService from "@core-ui/ContextServices/GitIndexService";
import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import SourceDataService from "@core-ui/ContextServices/SourceDataService";
import WorkspaceService from "@core-ui/ContextServices/Workspace";
import { useApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import { traced } from "@ext/loggers/opentelemetry";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CatalogSyncValue, CatalogSyncValues, GlobalSyncCountContext } from "./GlobalSyncCount";
import { mergeSyncCounts } from "./mergeSyncCounts";
import syncCountsCache from "./syncCountsCache";

const FOCUS_REFRESH_DELAY = 5000;
const FETCH_BACKGROUND_INTERVAL = 1000 * 60 * 10; // 10 min
const INITIAL_NETWORK_REFRESH_DELAY = 5000; // let the app paint before the first networked fetch

const NO_CHANGES: CatalogSyncValue = { pull: 0, push: 0, changed: 0, hasChanges: false };

type UpdateSyncCount = GlobalSyncCountContext["updateSyncCount"];
type Ask = (fetch: boolean) => Promise<void>;

type SyncCountsState = { workspacePath: string | undefined; counts: CatalogSyncValues };

const initialState = (workspacePath: string | undefined): SyncCountsState => ({
	workspacePath,
	counts: workspacePath ? syncCountsCache.read(workspacePath) : {},
});

const useSyncCountsState = (workspacePath: string | undefined) => {
	const [state, setState] = useState(() => initialState(workspacePath));
	const clock = useRef(0);
	const updatedAt = useRef(new Map<string, number>());

	let current = state;
	if (state.workspacePath !== workspacePath) {
		current = initialState(workspacePath);
		setState(current);
	}

	useEffect(() => {
		if (current.workspacePath) syncCountsCache.write(current.workspacePath, current.counts);
	}, [current]);

	const updateSyncCount = useCallback<UpdateSyncCount>((name, update) => {
		const version = ++clock.current;
		setState((prev) => {
			const next = update(prev.counts[name]);
			if (!next || next === prev.counts[name]) return prev;
			updatedAt.current.set(name, Math.max(updatedAt.current.get(name) ?? 0, version));
			return { ...prev, counts: { ...prev.counts, [name]: next } };
		});
	}, []);

	const startRequest = useCallback(() => ++clock.current, []);

	const applyAnswer = useCallback((askedFor: string, askedAt: number, answer: SyncCounts) => {
		const updatedSinceAsked = (name: string) => (updatedAt.current.get(name) ?? 0) > askedAt;
		setState((prev) =>
			prev.workspacePath === askedFor
				? { ...prev, counts: mergeSyncCounts(prev.counts, answer, updatedSinceAsked) }
				: prev,
		);
	}, []);

	return { counts: current.counts, updateSyncCount, startRequest, applyAnswer };
};

/** One request at a time, so answers arrive in order; asks made meanwhile collapse into one, networked if any was. */
const useSyncCountRequests = (send: Ask): Ask => {
	const sendRef = useRef(send);
	sendRef.current = send;
	const queue = useRef<{ running: Promise<void> | null; next: boolean | null }>({ running: null, next: null });

	return useCallback((fetch: boolean) => {
		const q = queue.current;
		q.next = q.next === true || fetch;
		q.running ??= (async () => {
			while (q.next !== null) {
				const next = q.next;
				q.next = null;
				await sendRef.current(next);
			}
			q.running = null;
		})();
		return q.running;
	}, []);
};

// Local counts first; the networked fetch of every catalog waits until the page has painted.
const useCountOnEveryPage = (
	apiUrlCreator: ApiUrlCreator,
	workspacePath: string | undefined,
	sourceDataCount: number,
	ask: Ask,
) => {
	// biome-ignore lint/correctness/useExhaustiveDependencies: a new page comes with a new apiUrlCreator
	useEffect(() => {
		if (!workspacePath || !sourceDataCount) return;
		void ask(false);
		const timer = setTimeout(() => void ask(true), INITIAL_NETWORK_REFRESH_DELAY);
		return () => clearTimeout(timer);
	}, [apiUrlCreator, workspacePath, sourceDataCount, ask]);
};

const useCountOnFocus = (enabled: boolean, fetchSyncCounts: Ask) => {
	const lastFocusTime = useRef(Date.now());

	useEffect(() => {
		if (!enabled) return;

		let timer: ReturnType<typeof setTimeout> | undefined;
		const refreshEvery = (delay: number) => {
			clearTimeout(timer);
			timer = setTimeout(async () => {
				await fetchSyncCounts(true);
				refreshEvery(delay);
			}, delay);
		};

		const onFocus = () => {
			if (Date.now() - lastFocusTime.current > FOCUS_REFRESH_DELAY) void fetchSyncCounts(false);
			lastFocusTime.current = Date.now();
			refreshEvery(FETCH_BACKGROUND_INTERVAL);
		};
		const onBlur = () => {
			lastFocusTime.current = Date.now();
			refreshEvery(FETCH_BACKGROUND_INTERVAL * 2);
		};

		window.addEventListener("focus", onFocus);
		window.addEventListener("blur", onBlur);
		return () => {
			window.removeEventListener("focus", onFocus);
			window.removeEventListener("blur", onBlur);
			clearTimeout(timer);
		};
	}, [enabled, fetchSyncCounts]);
};

const useIndexChanges = (updateSyncCount: UpdateSyncCount) => {
	useEffect(() => {
		const token = GitIndexService.events.on("index-changed", ({ catalogName, changed }) =>
			updateSyncCount(catalogName, (count) => {
				const base = count ?? NO_CHANGES;
				const hasChanges = changed > 0 || base.pull > 0 || base.push > 0;
				if (base.changed === changed && base.hasChanges === hasChanges) return count;
				return { ...base, changed, hasChanges };
			}),
		);
		return () => GitIndexService.events.off(token);
	}, [updateSyncCount]);
};

export const useCatalogSyncCounts = (): GlobalSyncCountContext => {
	const apiUrlCreator = useApiUrlCreator();
	const fetchAllowed = !PageDataContextService.value.conf.isReadOnly;
	const sourceDataCount = SourceDataService.value?.length ?? 0;
	const workspace = WorkspaceService.current();
	const workspacePath = fetchAllowed && WorkspaceService.hasActive() ? workspace?.path : undefined;
	const timerKey = `${workspace?.name}_all`;

	const { counts, updateSyncCount, startRequest, applyAnswer } = useSyncCountsState(workspacePath);
	const [isLoading, setIsLoading] = useState(false);

	const latest = useRef({ apiUrlCreator, workspacePath, timerKey });
	latest.current = { apiUrlCreator, workspacePath, timerKey };

	const send = useCallback(
		(fetch: boolean) =>
			traced("sync-counts-load", async () => {
				// A count taken while an article save is on its way misses that save.
				await AppBusy.settled("save");
				const target = latest.current;
				if (!target.workspacePath) return;

				const askedAt = startRequest();
				setIsLoading(true);
				try {
					if (fetch) CatalogFetchTimersService.setTimer(target.timerKey);
					const url = target.apiUrlCreator.getAllSyncCountUrl(fetch, true);
					const response = await FetchService.fetchInBackground<SyncCounts>(url);
					if (response.ok) applyAnswer(target.workspacePath, askedAt, await response.json());
				} finally {
					setIsLoading(false);
				}
			}).catch(() => {}),
		[startRequest, applyAnswer],
	);

	const ask = useSyncCountRequests(send);

	const fetchSyncCounts = useCallback(
		async (fetch = false) => {
			if (!latest.current.workspacePath) return;
			await ask(fetch || CatalogFetchTimersService.canFetch(latest.current.timerKey));
		},
		[ask],
	);

	useCountOnEveryPage(apiUrlCreator, workspacePath, sourceDataCount, ask);
	useCountOnFocus(!!workspacePath, fetchSyncCounts);
	useIndexChanges(updateSyncCount);

	const totalPullCount = useMemo(
		() => Object.values(counts).filter((count) => count.pull > 0 || count.hasChanges).length,
		[counts],
	);

	return useMemo(
		() => ({ syncCounts: counts, updateSyncCount, fetchSyncCounts, totalPullCount, isLoading }),
		[counts, updateSyncCount, fetchSyncCounts, totalPullCount, isLoading],
	);
};
