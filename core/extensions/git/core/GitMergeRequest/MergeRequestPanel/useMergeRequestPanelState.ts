import { useRouter } from "@core/Api/useRouter";
import type ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import FetchService from "@core-ui/ApiServices/FetchService";
import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import { usePlatform } from "@core-ui/hooks/usePlatform";
import useWatch from "@core-ui/hooks/useWatch";
import { useApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import { useCatalogPropsStore } from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";
import { extractCatalogName } from "@core-ui/utils/extractCatalogName";
import BranchUpdaterService from "@ext/git/actions/Branch/BranchUpdaterService/logic/BranchUpdaterService";
import OnBranchUpdateCaller from "@ext/git/actions/Branch/BranchUpdaterService/model/OnBranchUpdateCaller";
import SyncService from "@ext/git/actions/Sync/logic/SyncService";
import type GitBranchData from "@ext/git/core/GitBranch/model/GitBranchData";
import { MERGE_REQUEST_PANEL_ID } from "@ext/git/core/GitMergeRequest/constants";
import { refreshSchedule } from "@ext/git/core/GitMergeRequest/logic/schedule/scheduleActions";
import { type ScheduleClient, useScheduleClient } from "@ext/git/core/GitMergeRequest/logic/schedule/scheduleClient";
import { mergeRequestStore, useMergeRequestStore } from "@ext/git/core/GitMergeRequest/logic/store/MergeRequestStore";
import type { MergeRequest } from "@ext/git/core/GitMergeRequest/model/MergeRequest";
import { useFloatingPanelStore } from "@ui-kit/FloatingPanel";
import { useCallback, useEffect, useLayoutEffect, useRef } from "react";

export const useMergeRequestPanelState = () => {
	const apiUrlCreator = useApiUrlCreator();
	const apiUrlCreatorRef = useRef<ApiUrlCreator>(apiUrlCreator);
	// The branch update calls back outside rendering: what it needs from context is kept current here.
	const scheduleRef = useRef({ client: null as ScheduleClient | null, userMail: undefined as string | undefined });
	scheduleRef.current = { client: useScheduleClient(), userMail: PageDataContextService.value?.user?.info?.mail };
	const { isDocportal } = usePlatform();
	const catalogName = useCatalogPropsStore((state) => extractCatalogName(state.data?.name));
	const setPanelOpen = useFloatingPanelStore((state) => state.setIsOpen);
	const router = useRouter();
	const routerRef = useRef(router);
	routerRef.current = router;
	const { mergeRequest, isDraft, setMergeRequest, setIsDraft } = useMergeRequestStore((state) => ({
		mergeRequest: state.mergeRequest,
		isDraft: state.isDraft,
		setMergeRequest: state.setMergeRequest,
		setIsDraft: state.setIsDraft,
	}));

	useWatch(() => {
		apiUrlCreatorRef.current = apiUrlCreator;
	}, [apiUrlCreator]);

	const lastBranch = useRef<GitBranchData | null>(null);
	const panelOpen = useFloatingPanelStore((state) => state.panels[MERGE_REQUEST_PANEL_ID]?.isOpen ?? false);

	const updateMergeRequest = useCallback(
		async (branch: GitBranchData) => {
			if (isDocportal) return;
			lastBranch.current = branch;

			const response = await FetchService.fetch<MergeRequest | undefined>(
				apiUrlCreatorRef.current.getDraftMergeRequest(),
				undefined,
				undefined,
				undefined,
				false,
			);
			const draft = response.ok ? await response.json() : null;
			const nextMergeRequest = draft || branch?.mergeRequest || null;

			setIsDraft(!!draft && !branch?.mergeRequest);
			setMergeRequest(nextMergeRequest);
			if (!nextMergeRequest) setPanelOpen(MERGE_REQUEST_PANEL_ID, false);
			const { client, userMail } = scheduleRef.current;
			await refreshSchedule(
				apiUrlCreatorRef.current,
				client,
				userMail,
				nextMergeRequest,
				branch ?? null,
				(path) => routerRef.current.pushPath(path),
				useFloatingPanelStore.getState().panels[MERGE_REQUEST_PANEL_ID]?.isOpen ?? false,
			);
		},
		[isDocportal, setIsDraft, setMergeRequest, setPanelOpen],
	);

	// Opening the panel brings the schedule and the conflicts up to date: they are checked only while it is open.
	useEffect(() => {
		if (panelOpen && lastBranch.current) void updateMergeRequest(lastBranch.current);
	}, [panelOpen, updateMergeRequest]);

	useEffect(() => {
		mergeRequestStore.setState({
			refresh: async () => {
				if (lastBranch.current) await updateMergeRequest(lastBranch.current);
			},
		});
	}, [updateMergeRequest]);

	// biome-ignore lint/correctness/useExhaustiveDependencies: refreshes state for the active catalog and API context
	useEffect(() => {
		if (isDocportal) return;

		const onUpdateBranch = (branch: GitBranchData) => void updateMergeRequest(branch);
		const syncFinishToken = SyncService.events.on("finish", () => {
			void BranchUpdaterService.updateBranch(apiUrlCreatorRef.current, OnBranchUpdateCaller.MergeRequest);
		});
		BranchUpdaterService.addListener(onUpdateBranch);

		return () => {
			SyncService.events.off(syncFinishToken);
			BranchUpdaterService.removeListener(onUpdateBranch);
		};
	}, [catalogName, isDocportal, updateMergeRequest]);

	// biome-ignore lint/correctness/useExhaustiveDependencies: catalog changes must reset panel state
	useLayoutEffect(() => {
		BranchUpdaterService.reset();
		lastBranch.current = null;
		setPanelOpen(MERGE_REQUEST_PANEL_ID, false);
		setMergeRequest(null);
		setIsDraft(false);
		mergeRequestStore.getState().reset();
	}, [catalogName, setIsDraft, setMergeRequest, setPanelOpen]);

	return { mergeRequest, isDraft };
};
