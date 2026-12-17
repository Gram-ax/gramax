import LazyDiffFileInputTauri from "@components/Atoms/FileInput/DiffFileInput/LazyDiffFileInput";
import LazyFileInputTauri from "@components/Atoms/FileInput/LazyFileInput";
import * as tauriCommands from "../../../apps/tauri/src/window/commands";
import { createDesktopDocxFileSaver } from "../../../apps/tauri/src/window/docxFileSaver";
import enterpriseLogin from "../../../apps/tauri/src/window/enterpriseLogin";
import savesPdfToFile from "../../../apps/tauri/src/window/savesPdfToFile";
import TauriLink from "../../../apps/web/src/components/Atoms/Link";
import useUrlObjectImage2 from "../../../apps/web/src/hooks/useUrlObjectImage";
import getWebFetchService from "../../../apps/web/src/logic/Api/getWebFetchService";
import TauriRouter from "../../../apps/web/src/logic/Api/WebRouter";
import { getPdfjs } from "../../../apps/web/src/pdfjs/getPdfjs";
import gesCloudAcceptInvite from "../../../core/extensions/enterprise-cloud/desktop/gesCloudAcceptInvite";
import gesCloudLogin from "../../../core/extensions/enterprise-cloud/desktop/gesCloudLogin";
import gesCloudOpenAcquiring from "../../../core/extensions/enterprise-cloud/desktop/gesCloudOpenAcquiring";
import type { PdfFileSaver } from "../../../core/extensions/print/types";
import type { DynamicModules } from "..";
import { isTauriMobile } from "../env";

const desktopPdfFileSaver: PdfFileSaver = {
	chooseDestination: tauriCommands.choosePdfDestination,
	save: tauriCommands.savePdf,
	showInFolder: tauriCommands.showInFolder,
};

export const getTauriModules = (): DynamicModules => {
	return {
		Link: TauriLink,
		Router: TauriRouter,
		useImage: useUrlObjectImage2,
		Fetcher: getWebFetchService(),
		openChildWindow: tauriCommands.openChildWindow,
		enterpriseLogin,
		gesCloudLogin,
		gesCloudOpenAcquiring,
		gesCloudAcceptInvite,
		FileInput: LazyFileInputTauri,
		DiffFileInput: LazyDiffFileInputTauri,
		openDirectory: tauriCommands.openDirectory,
		httpFetch: tauriCommands.httpFetch,
		mailFetch: tauriCommands.mailFetch,
		setBadge: tauriCommands.setBadge,
		openInDefaultApp: tauriCommands.openInDefaultApp,
		showInFolder: tauriCommands.showInFolder,
		pdfFileSaver: () => (savesPdfToFile(navigator.userAgent) && !isTauriMobile() ? desktopPdfFileSaver : null),
		docxFileSaver: () => (!isTauriMobile() ? createDesktopDocxFileSaver() : null),
		openWindowWithUrl: tauriCommands.openWindowWithUrl,
		openInWeb: tauriCommands.openInWeb,
		getPdfjs,
		updateCheck: tauriCommands.updateCheck,
		updateInstallFromCache: tauriCommands.updateInstallByPath,
		updateInstall: tauriCommands.updateInstall,
		getAppVersion: tauriCommands.getAppVersion,
		showLogs: tauriCommands.showLogs,
	};
};

const resolveFrontendModule = <K extends keyof DynamicModules>(name: K): DynamicModules[K] => {
	const modules = getTauriModules();
	const module = modules?.[name];
	if (!module) throw new Error(`module ${name} not found`);
	return module;
};

export default resolveFrontendModule;
