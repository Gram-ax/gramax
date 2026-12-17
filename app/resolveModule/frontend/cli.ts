import Link from "../../../apps/cli/src/Components/Atoms/Link";
import StaticRouter from "../../../apps/cli/src/logic/api/StaticRouter";
import { getPdfjs } from "../../../apps/web/src/pdfjs/getPdfjs";
import useUrlImage from "../../../core/components/Atoms/Image/useUrlImage";
import type { DynamicModules } from "..";

export const getCliModules = (): DynamicModules => {
	return {
		Link: Link,
		Router: StaticRouter,
		Fetcher: () => {
			return { ok: true, json: () => Promise.resolve({}) };
		},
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
	const modules = getCliModules();
	const module = modules?.[name];
	if (!module) throw new Error(`module ${name} not found`);
	return module;
};

export default resolveFrontendModule;
