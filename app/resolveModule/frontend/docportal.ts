import Link from "../../../apps/cli/src/Components/Atoms/Link";
import DocportalFetcher from "../../../apps/docportal/client/logic/DocportalFetcher";
import DocportalRouter from "../../../apps/docportal/client/logic/DocportalRouter";
import { getPdfjs } from "../../../apps/docportal/client/pdfjs/getPdfjs";
import useUrlImage from "../../../core/components/Atoms/Image/useUrlImage";
import type { DynamicModules } from "..";

export const getDocportalModules = (): DynamicModules => {
	return {
		Link: Link,
		Router: DocportalRouter,
		Fetcher: DocportalFetcher,
		useImage: useUrlImage,
		enterpriseLogin: () => Promise.resolve(null),
		openChildWindow: (params) =>
			typeof window === "undefined" ? undefined : window.open(params.url, params.name, params.features),
		openDirectory: () => "",
		FileInput: () => null,
		DiffFileInput: () => null,
		httpFetch: () => undefined,
		mailFetch: () => undefined,
		setBadge: () => undefined,
		openInDefaultApp: () => undefined,
		showInFolder: () => undefined,
		pdfFileSaver: () => null,
		docxFileSaver: () => null,
		openWindowWithUrl: () => undefined,
		openInWeb: () => undefined,
		gesCloudLogin: () => undefined,
		gesCloudOpenAcquiring: () => Promise.resolve(),
		gesCloudAcceptInvite: () => Promise.resolve(false),
		getPdfjs,
		updateCheck: () => undefined,
		updateInstallFromCache: () => undefined,
		updateInstall: () => undefined,
		getAppVersion: () => undefined,
		showLogs: () => undefined,
	};
};

const resolveFrontendModule = <K extends keyof DynamicModules>(name: K): DynamicModules[K] => {
	const modules = getDocportalModules();
	const module = modules?.[name];
	if (!module) throw new Error(`module ${name} not found`);
	return module;
};

export default resolveFrontendModule;
