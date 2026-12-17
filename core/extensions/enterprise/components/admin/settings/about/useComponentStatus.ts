import { useSettings } from "@ext/enterprise/components/admin/contexts/SettingsContext";
import { GesError } from "@ext/enterprise/errors/GesError";
import type { SystemStatus } from "@ext/enterprise/types/SystemStatus";
import ErrorConfirmService from "@ext/errorHandlers/client/ErrorConfirmService";
import DefaultError from "@ext/errorHandlers/logic/DefaultError";
import ErrorCode from "@ext/errorHandlers/model/ErrorCode";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { expireComponentStatus } from "./expireComponentStatus";

const STATUS_REFRESH_INTERVAL_MS = 60_000;
const STATUS_REQUEST_TIMEOUT_MS = 10_000;

export const useComponentStatus = (refreshIntervalMs = STATUS_REFRESH_INTERVAL_MS) => {
	const [now, setNow] = useState(Date.now);
	const { getSystemStatus } = useSettings();
	const [snapshot, setSnapshot] = useState<SystemStatus>();
	const [loading, setLoading] = useState(true);
	const [failed, setFailed] = useState(false);
	const request = useRef(0);
	const pending = useRef<AbortController>();

	const load = useCallback(async () => {
		if (pending.current) return;
		const controller = new AbortController();
		pending.current = controller;
		const current = ++request.current;
		const timeout = setTimeout(
			() => controller.abort(new DOMException("Component status request timed out", "TimeoutError")),
			STATUS_REQUEST_TIMEOUT_MS,
		);
		setLoading(true);
		setFailed(false);
		try {
			const next = await getSystemStatus(controller.signal);
			if (current === request.current && !controller.signal.aborted) {
				setSnapshot(next);
				setNow(Date.now());
			}
		} catch (error) {
			if (current !== request.current) return;
			if (!controller.signal.aborted && !(error instanceof GesError))
				ErrorConfirmService.notify(new DefaultError(null, error, { errorCode: ErrorCode.CommandFailed }));
			setFailed(true);
		} finally {
			clearTimeout(timeout);
			if (current === request.current) {
				pending.current = undefined;
				setLoading(false);
			}
		}
	}, [getSystemStatus]);

	useEffect(() => {
		void load();
		const refreshVisiblePage = () => {
			setNow(Date.now());
			if (document.visibilityState === "visible") void load();
		};
		const timer = setInterval(refreshVisiblePage, refreshIntervalMs);
		document.addEventListener("visibilitychange", refreshVisiblePage);
		return () => {
			clearInterval(timer);
			document.removeEventListener("visibilitychange", refreshVisiblePage);
			request.current++;
			pending.current?.abort();
			pending.current = undefined;
		};
	}, [load, refreshIntervalMs]);

	const currentSnapshot = useMemo(() => expireComponentStatus(snapshot, now), [snapshot, now]);
	return { snapshot: currentSnapshot, loading, failed, reload: load };
};
