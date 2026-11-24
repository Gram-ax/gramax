import { getExecutingEnvironment } from "@app/resolveModule/env";
import resolveModule from "@app/resolveModule/frontend";
import formateName from "@core/utils/formateName";
import FetchService from "@core-ui/ApiServices/FetchService";
import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import { useApiUrlCreator, useGetApiUrlCreator } from "@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider";
import { refreshPage } from "@core-ui/utils/initGlobalFuncs";
import t from "@ext/localization/locale/translate";
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
} from "@ui-kit/AlertDialog";
import { useEffect, useState } from "react";
import { moveToGesVersion } from "./moveToGesVersion";
import { shouldShowGesVersionModal } from "./shouldShowGesVersionModal";

const IN_PROGRESS_RETRY_MS = 1000;

/**
 * Desktop-only guard. When the app is connected to a GES whose version diverges
 * from the installed build, it shows a blocking modal offering to either leave
 * the GES or move the app to the GES-compatible version. Renders nothing in any
 * other environment or when the versions are compatible.
 */
const GesVersionGuard = () => {
	const isTauri = getExecutingEnvironment() === "tauri";

	const pageDataContext = PageDataContextService.value;
	const apiUrlCreator = useApiUrlCreator();
	const getApiUrlCreator = useGetApiUrlCreator();

	const activeGesUrl = pageDataContext?.conf?.activeGesUrl;
	const isProduction = pageDataContext?.conf?.isProduction;
	const isRelease = pageDataContext?.conf?.isRelease;

	// The GES workspace, resolved by its url rather than by the active workspace —
	// the incompatibility does not depend on which workspace is currently open.
	const gesWorkspace = pageDataContext?.workspace?.workspaces?.find((wc) => wc.enterprise?.gesUrl === activeGesUrl);

	const [gesVersion, setGesVersion] = useState<string | null>(null);
	// The installed bundle version, not `conf.buildVersion`: on `release/*` branches the latter is
	// the last day of the release month, while the bundle (and the GES `APP_VERSION`) carry the build date.
	const [appVersion, setAppVersion] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);
	const [moveFailed, setMoveFailed] = useState(false);

	useEffect(() => {
		if (!isTauri) return;

		let cancelled = false;
		void (async () => {
			try {
				const version = await resolveModule("getAppVersion")();
				if (!cancelled) setAppVersion(version ?? null);
			} catch {
				/* version stays unknown, the modal stays closed */
			}
		})();

		return () => {
			cancelled = true;
		};
	}, [isTauri]);

	useEffect(() => {
		const apiUrlCreator = getApiUrlCreator();
		if (!isTauri || !activeGesUrl) {
			setGesVersion(null);
			return;
		}

		let cancelled = false;
		void (async () => {
			try {
				const res = await FetchService.fetch(apiUrlCreator.getGesVersionUrl());
				if (!res.ok) return;
				const version = (await res.json()) as string | null;
				if (!cancelled) setGesVersion(version);
			} catch {
				/* GES unreachable — version stays unknown, the modal stays closed */
			}
		})();

		return () => {
			cancelled = true;
		};
	}, [isTauri, activeGesUrl, getApiUrlCreator]);

	if (!isTauri) return null;
	if (!shouldShowGesVersionModal({ activeGesUrl, gesVersion, appVersion, isProduction, isRelease })) return null;

	const exitGes = async () => {
		if (busy || !gesWorkspace) return;
		setBusy(true);
		try {
			const res = await FetchService.fetch(apiUrlCreator.getLogoutEnterpriseUrl(gesWorkspace.path));
			// FetchService reports a failed logout itself and does not throw; the modal stays, so give the buttons back.
			if (!res.ok) return setBusy(false);
			await refreshPage();
		} catch {
			setBusy(false);
		}
	};

	const proceed = async () => {
		if (busy) return;
		setBusy(true);
		setMoveFailed(false);
		try {
			// The check clears the cache, pins the request to the GES version and downloads
			// the build; the install restarts the app. Returning from here therefore always means
			// nothing was installed: no build for the GES version ("up-to-date"), a failed
			// check or download, or an install that did not restart the app.
			await moveToGesVersion({
				check: (clearCache) => resolveModule("updateCheck")(clearCache, { manual: true }),
				install: () => resolveModule("updateInstall")(),
				wait: () => new Promise((resolve) => setTimeout(resolve, IN_PROGRESS_RETRY_MS)),
			});
		} catch {
			/* reported below, same as any other return */
		}
		// The user stays in the blocking modal, so say that the move did not happen instead of
		// silently giving the buttons back.
		setMoveFailed(true);
		setBusy(false);
	};

	const name = formateName(gesWorkspace?.name ?? "", { replaceHyphensWithNonBreaking: true });
	const description = t("enterprise.ges-version.description").replace("{name}", name);

	return (
		<AlertDialog open>
			<AlertDialogContent onEscapeKeyDown={(e) => e.preventDefault()} status="warning">
				<AlertDialogHeader>
					<AlertDialogTitle>{t("enterprise.ges-version.title")}</AlertDialogTitle>
					<AlertDialogDescription>{description}</AlertDialogDescription>
					{moveFailed && (
						<AlertDialogDescription>{t("enterprise.ges-version.move-failed")}</AlertDialogDescription>
					)}
				</AlertDialogHeader>
				<AlertDialogFooter>
					<AlertDialogAction
						disabled={busy || !gesWorkspace}
						onClick={exitGes}
						type="button"
						variant="outline"
					>
						{t("enterprise.ges-version.exit")}
					</AlertDialogAction>
					<AlertDialogAction disabled={busy} onClick={proceed} type="button" variant="primary">
						{t("enterprise.ges-version.continue")}
					</AlertDialogAction>
				</AlertDialogFooter>
			</AlertDialogContent>
		</AlertDialog>
	);
};

export default GesVersionGuard;
