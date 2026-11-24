import { useRouter } from "@core/Api/useRouter";
import type ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import ModalToOpenService from "@core-ui/ContextServices/ModalToOpenService/ModalToOpenService";
import ModalToOpen from "@core-ui/ContextServices/ModalToOpenService/model/ModalsToOpen";
import SyncService from "@ext/git/actions/Sync/logic/SyncService";
import getPathnamePullData from "@ext/git/core/GitPathnameHandler/pull/logic/getPathnamePullData";
import { useEffect, useLayoutEffect, useState } from "react";
import { createStore } from "zustand/vanilla";

/** Where the catalog stands against its repository, as found when a page was opened. */
export type PathnamePullStatus = "idle" | "pulling" | "synced" | "needs-sync" | "failed";

interface PathnamePullState {
	path: string;
	status: PathnamePullStatus;
}

const pathnamePullStore = createStore<PathnamePullState>(() => ({ path: null, status: "idle" }));

export const setPathnamePullStatus = (path: string, status: PathnamePullStatus) =>
	pathnamePullStore.setState({ path, status });

const setStatusOfOpenedPage = (status: PathnamePullStatus) => {
	const { path } = pathnamePullStore.getState();
	if (path !== null) setPathnamePullStatus(path, status);
};

/** Every sync speaks for the opened page, whoever started it: the Sync button, publishing, the page itself. */
export const useFollowSyncs = () => {
	useEffect(() => {
		const tokens = [
			SyncService.events.on("start", () => setStatusOfOpenedPage("pulling")),
			SyncService.events.on("finish", ({ syncData }) =>
				setStatusOfOpenedPage(syncData.mergeData.ok ? "synced" : "needs-sync"),
			),
			SyncService.events.on("error", () => setStatusOfOpenedPage("failed")),
		];
		return () => tokens.forEach((token) => SyncService.events.off(token));
	}, []);
};

/**
 * The status of the page on screen; another page's pull says nothing about it. Kept in React state, not read
 * through a store hook: a store hook re-renders at once, before the page the sync has just re-read, and the
 * old 404 would show for a moment as already synced.
 */
export const usePathnamePullStatus = (): PathnamePullStatus => {
	const { path } = useRouter();
	const [state, setState] = useState(pathnamePullStore.getState);
	useLayoutEffect(() => {
		setState(pathnamePullStore.getState());
		return pathnamePullStore.subscribe(setState);
	}, []);
	return state.path === path ? state.status : "idle";
};

const pull = async (apiUrlCreator: ApiUrlCreator, path: string) => {
	const pullData = await getPathnamePullData(apiUrlCreator);

	if (!pullData) return setPathnamePullStatus(path, "failed");
	if (!pullData.haveToPull) return setPathnamePullStatus(path, "synced");
	if (pullData.canPull) return SyncService.sync(apiUrlCreator);

	setPathnamePullStatus(path, "needs-sync");
	ModalToOpenService.setValue(ModalToOpen.PullHandler);
};

export const pullForPage = async (apiUrlCreator: ApiUrlCreator, path: string) => {
	setPathnamePullStatus(path, "pulling");
	try {
		await pull(apiUrlCreator, path);
	} catch (e) {
		setPathnamePullStatus(path, "failed");
		throw e;
	}
};
