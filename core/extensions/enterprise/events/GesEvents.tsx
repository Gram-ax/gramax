import { getExecutingEnvironment } from "@app/resolveModule/env";
import { useAvailableCatalogsStore } from "@components/HomePage/AvailableCatalogs/availableCatalogsStore";
import { useAvailableCatalogsContext } from "@components/HomePage/AvailableCatalogs/useAvailableCatalogsContext";
import type ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import FetchService from "@core-ui/ApiServices/FetchService";
import WorkspaceAssetsService, { type WorkspaceAssetsInterface } from "@core-ui/ContextServices/WorkspaceAssetsService";
import { useGetApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import { refreshPage } from "@core-ui/utils/initGlobalFuncs";
import {
	gesEventsSocket,
	INVALIDATE_EVENT,
	type InvalidationScope,
} from "@ext/enterprise/events/socket/GesEventsSocket";
import { useGesEventsSocketStore } from "@ext/enterprise/events/socket/gesEventsSocketStore";
import { useGesSocketCredentials } from "@ext/enterprise/events/socket/useGesSocketCredentials";
import ErrorConfirmService from "@ext/errorHandlers/client/ErrorConfirmService";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import ErrorCode from "@ext/errorHandlers/model/ErrorCode";
import { Level, traced } from "@ext/loggers/opentelemetry";
import { useEffect, useRef } from "react";

// Every client hears an invalidation at once; spread their requests so GES does not take them all in one moment.
const MAX_SPREAD_MS = 3000;
// A portal's server reloads its workspace from GES on the same event: its browsers must not ask for the page first.
const PORTAL_SERVER_HEAD_START_MS = 1500;

type Assets = Pick<WorkspaceAssetsInterface, "refreshStyle" | "refreshHomeLogo">;

const isPortal = () => getExecutingEnvironment() === "docportal";

const useGesEventsConnection = () => {
	const { gesUrl, userEmail, token } = useGesSocketCredentials();

	useEffect(() => {
		if (!gesUrl || !userEmail || !token) return;
		useGesEventsSocketStore.getState().connect(userEmail, gesUrl, token);
	}, [gesUrl, userEmail, token]);
};

const refreshPermissions = async (apiUrlCreator: ApiUrlCreator): Promise<boolean> => {
	const res = await FetchService.fetchInBackground<{ changed: boolean }>(
		apiUrlCreator.refreshEnterprisePermissions(),
	);
	return res.ok ? (await res.json()).changed : false;
};

const refreshWorkspace = async (apiUrlCreator: ApiUrlCreator, assets: Assets) => {
	await FetchService.fetchInBackground(apiUrlCreator.refreshEnterpriseWorkspace());
	assets.refreshStyle();
	await assets.refreshHomeLogo();
};

const applyInvalidation = async (
	scopes: Set<InvalidationScope>,
	getApiUrlCreator: () => ApiUrlCreator,
	assets: Assets,
	getContextKey: () => string | undefined,
) => {
	const onPortal = isPortal();
	let pageChanged = false;

	if (scopes.has("permissions")) pageChanged = onPortal || (await refreshPermissions(getApiUrlCreator()));
	if (scopes.has("workspace")) {
		if (!onPortal) await refreshWorkspace(getApiUrlCreator(), assets);
		pageChanged = true;
	}
	// GES lists a user only the catalogs their rights let them read.
	const contextKey = getContextKey();
	if (contextKey && (scopes.has("catalogs") || scopes.has("permissions"))) {
		const catalogsChanged = await useAvailableCatalogsStore.getState().load(getApiUrlCreator(), {
			refreshPage: false,
			background: true,
			contextKey,
		});
		pageChanged ||= catalogsChanged;
	}
	if (pageChanged) await refreshPage();
};

const useGesInvalidation = () => {
	const getApiUrlCreator = useGetApiUrlCreator();
	const contextKey = useAvailableCatalogsContext();
	const contextKeyRef = useRef(contextKey);
	contextKeyRef.current = contextKey;
	const assets: Assets = WorkspaceAssetsService.value();
	const assetsRef = useRef(assets);
	assetsRef.current = assets;

	useEffect(() => {
		const pending = new Set<InvalidationScope>();
		let timer: ReturnType<typeof setTimeout> | null = null;
		let applying: Promise<void> = Promise.resolve();

		const flush = () => {
			timer = null;
			applying = applying.then(() => {
				const scopes = new Set(pending);
				pending.clear();
				return traced("ges-invalidation", { level: Level.Commands }, () =>
					applyInvalidation(scopes, getApiUrlCreator, assetsRef.current, () => contextKeyRef.current),
				).catch((error) =>
					ErrorConfirmService.notify(new DefaultError(null, error, { errorCode: ErrorCode.CommandFailed })),
				);
			});
		};

		const onInvalidate = (scopes: unknown) => {
			for (const scope of scopes as InvalidationScope[]) pending.add(scope);
			const headStart = isPortal() ? PORTAL_SERVER_HEAD_START_MS : 0;
			timer ??= setTimeout(flush, headStart + Math.random() * MAX_SPREAD_MS);
		};

		gesEventsSocket.on(INVALIDATE_EVENT, onInvalidate);
		return () => {
			gesEventsSocket.off(INVALIDATE_EVENT, onInvalidate);
			if (timer) clearTimeout(timer);
		};
	}, [getApiUrlCreator]);
};

export const GesEvents = () => {
	useGesEventsConnection();
	useGesInvalidation();
	return null;
};
