import { env } from "@app/resolveModule/env";
import useWatch from "@core-ui/hooks/useWatch";
import { Level, traced } from "@ext/loggers/opentelemetry";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { useCallback, useEffect, useRef, useState } from "react";
import { updateInstall, updateIsReady, updateTakeStartupError } from "../window/commands";
import { createUpdateEventsChannel, UpdateAcceptance } from "./updateEvents";
import useAutoUpdateCheck from "./useAutoUpdateCheck";

export type UpdateIncoming = {
	version: string;
	pubDate: string;
};

export type UpdateDownloadProgress = {
	bytes: number;
	chunk: number;
	total: number | null;
	bytesPerSec: number;
	etaSec: number | null;
};

export type UpdaterErrorCode =
	| "check-enterprise-version"
	| "install-failed"
	| "not-installed"
	| "check-failed"
	| "download-failed"
	| "signature-mismatch"
	| "not-found"
	| "invalid-header"
	| "io"
	| "json"
	| "semver"
	| "url"
	| "reqwest"
	| "tauri"
	| "run-from-dmg"
	| "timed-out"
	| "updater";

export type UpdateErrorInner = {
	code: UpdaterErrorCode;
	message: string;
	src: string | null;
};

export type UpdateError =
	| {
			code: "check-enterprise-version";
			inner: UpdateErrorInner;
			src: string | null;
	  }
	| UpdateErrorInner;

export enum UpdateStatus {
	None,
	Incoming,
	Downloading,
	Ready,
	Error,
}

export type UpdateState =
	| { state: UpdateStatus.None; info: Record<string, never> }
	| { state: UpdateStatus.Incoming; info: UpdateIncoming }
	| { state: UpdateStatus.Downloading; info: UpdateDownloadProgress }
	| { state: UpdateStatus.Ready; info: Record<string, never> }
	| { state: UpdateStatus.Error; info: UpdateError };

const broadcast = createUpdateEventsChannel();

const INSTALLED_TOAST_DURATION = 2500;

const useUpdateChecker = () => {
	const [state, setState] = useState<UpdateState>({ state: UpdateStatus.None, info: {} as Record<string, never> });
	const [acceptance, setAcceptance] = useState<UpdateAcceptance>(UpdateAcceptance.None);
	const [installed, setInstalled] = useState(false);

	const ref = useRef(state);
	// A failed install on exit is announced again by the launch check; the error stays until the user acts on it.
	const holdsLaunchError = useRef(false);

	const resetUpdate = useCallback((noemit?: boolean) => {
		holdsLaunchError.current = false;
		if (!noemit) broadcast.postMessage({ type: "update:reset" });
		setState({ state: UpdateStatus.None, info: {} });
		setAcceptance(UpdateAcceptance.None);
	}, []);

	const install = useCallback(async () => {
		setAcceptance(UpdateAcceptance.Accepted);
		broadcast.postMessage({ type: "update:set-accept", payload: UpdateAcceptance.Accepted });
		await updateInstall();
	}, []);

	const decline = useCallback(
		(noemit?: boolean) => {
			if (!noemit) broadcast.postMessage({ type: "update:set-accept", payload: UpdateAcceptance.Declined });
			if (ref.current.state === UpdateStatus.Ready) return resetUpdate();
			setAcceptance(() => UpdateAcceptance.Declined);
		},
		[resetUpdate],
	);

	const accept = useCallback(
		async (noemit?: boolean) => {
			if (!noemit) broadcast.postMessage({ type: "update:set-accept", payload: UpdateAcceptance.Accepted });
			if (ref.current.state === UpdateStatus.Ready) return install();
			setAcceptance(UpdateAcceptance.Accepted);
		},
		[install],
	);

	// biome-ignore lint/correctness/useExhaustiveDependencies: intentionally
	useEffect(() => {
		const current = getCurrentWebviewWindow();

		void current.listen("update:incoming", (ev) => {
			setState(() => {
				if (ref.current?.state !== UpdateStatus.Ready && !holdsLaunchError.current)
					ref.current = { state: UpdateStatus.Incoming, info: ev.payload as UpdateIncoming };
				return ref.current;
			});
		});

		void current.listen("update:downloading", (ev) => {
			setState(() => {
				if (holdsLaunchError.current) return ref.current;
				ref.current = { state: UpdateStatus.Downloading, info: ev.payload as UpdateDownloadProgress };
				return ref.current;
			});
		});

		void current.listen("update:ready", () => {
			setState(() => {
				if (holdsLaunchError.current) return ref.current;
				ref.current = { state: UpdateStatus.Ready, info: {} };
				return ref.current;
			});
		});

		void current.listen("update:error", (ev) => {
			setState(() => {
				ref.current = { state: UpdateStatus.Error, info: ev.payload as UpdateError };
				return ref.current;
			});
		});

		broadcast.addEventListener("message", (ev) => {
			if (ev.data.type === "update:reset") resetUpdate(true);
			if (ev.data.type === "update:set-accept") {
				const payload = ev.data.payload as UpdateAcceptance;
				if (payload === UpdateAcceptance.Accepted) void accept(true);
				if (payload === UpdateAcceptance.Declined) decline(true);
			}
		});

		// The timer can download an update while no window is open, and then `update:ready` reaches nobody.
		void traced("update-is-ready", { level: Level.Internal }, updateIsReady)
			.then((ready) => {
				if (!ready) return;
				setState(() => {
					if (ref.current.state === UpdateStatus.Ready || holdsLaunchError.current) return ref.current;
					ref.current = { state: UpdateStatus.Ready, info: {} };
					return ref.current;
				});
			})
			.catch(() => {});

		// The install on exit failed before this window could listen for `update:error`.
		void traced("update-take-startup-error", { level: Level.Internal }, updateTakeStartupError)
			.then((error) => {
				if (!error) return;
				holdsLaunchError.current = true;
				setState(() => {
					ref.current = { state: UpdateStatus.Error, info: error };
					return ref.current;
				});
			})
			.catch(() => {});

		const maybeInstalled = env("UPDATE_INSTALLED");
		if (maybeInstalled) {
			const show = setTimeout(() => setInstalled(true), 800);
			const hide = setTimeout(() => setInstalled(false), 800 + INSTALLED_TOAST_DURATION);
			return () => {
				clearTimeout(show);
				clearTimeout(hide);
			};
		}
	}, []);

	useAutoUpdateCheck();

	useWatch(() => {
		if (ref.current.state !== UpdateStatus.Ready) return;

		if (acceptance === UpdateAcceptance.Accepted) void install();
		if (acceptance === UpdateAcceptance.Declined) resetUpdate();
	}, [acceptance, state, install, resetUpdate]);

	const dismissInstalled = useCallback(() => setInstalled(false), []);

	return { state, resetUpdate, acceptance, install, accept, decline, installed, dismissInstalled };
};

export default useUpdateChecker;
