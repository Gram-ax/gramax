/** biome-ignore-all lint/suspicious/noExplicitAny: idc */

import type DiffFileInput from "@components/Atoms/FileInput/DiffFileInput/DiffFileInputProps";
import type FileInput from "@components/Atoms/FileInput/FileInputProps";
import type useUrlImage from "@components/Atoms/Image/useUrlImage";
import type { Router } from "@core/Api/Router";
import type FileProvider from "@core/FileProvider/model/FileProvider";
import type ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import type { SignInErrorCode } from "@ext/enterpriseCommon/components/signIn/GesCloudSignInError";
import type { DocxFileSaver } from "@ext/export/DocxFileSaver";
import type Logger from "@ext/loggers/Logger";
import type {
	GetImageByPathOptions,
	GetImageByPathResult,
} from "@ext/markdown/elements/image/export/NodeImageProcessor";
import type { InAppMedia } from "@ext/media/logic/createInAppMedia";
import type { PortalMedia } from "@ext/media/logic/createPortalMedia";
import type { PdfFileSaver } from "@ext/print/types";
import type { ResourceParseClient } from "@ext/serach/modulith/resourceParse/ResourceParseClient";
import type { ModulithSearchClient } from "@ext/serach/modulith/search/ModulithSearchClient";
import type { ImageDimensions } from "@ext/wordExport/options/WordTypes";
import type DocportalCookie from "apps/docportal/server/logic/DocportalCookie";
import type TauriCookie from "apps/tauri/src/cookie/TauriCookie";
import type useUrlObjectImage from "apps/web/src/hooks/useUrlObjectImage";
import type WebCookie from "apps/web/src/logic/WebCookie";
import type { httpFetch, mailFetch, updateCheck } from "../../apps/tauri/src/window/commands";
import type Link from "../../core/components/Atoms/Link";
import type NodeCookie from "./backend/node/NodeCookie";

export type { UpdateCheckResult } from "../../apps/tauri/src/window/commands";

export interface DynamicModules {
	Link: typeof Link;
	Router: any;
	Fetcher: any;
	useImage: typeof useUrlImage | typeof useUrlObjectImage;
	FileInput: FileInput;
	DiffFileInput: DiffFileInput;
	openInDefaultApp: (path: string) => void | Promise<void>;
	showInFolder: (path: string) => void | Promise<void>;
	pdfFileSaver: () => PdfFileSaver | null;
	docxFileSaver: () => DocxFileSaver | null;
	openInWeb: (url: string) => void | Promise<void> | Window;
	enterpriseLogin: (url: string, apiUrlCreator: ApiUrlCreator, router: Router) => Promise<void>;
	gesCloudLogin: (
		url: string,
		apiUrlCreator: ApiUrlCreator,
		router: Router,
		gesCloudUrl: string,
		onSignInError: (code: SignInErrorCode) => void,
	) => Promise<void>;
	gesCloudOpenAcquiring: (url: string) => Promise<void>;
	gesCloudAcceptInvite: (inviteUrl: string) => Promise<boolean>;
	openDirectory: () => string | Promise<string>;
	openWindowWithUrl: (url: string) => void | Promise<void>;
	openChildWindow: ({
		url,
		redirect,
		name,
		features,
	}: {
		url: string;
		redirect?: string;
		name?: string;
		features?: string;
	}) => Promise<Window> | Window;
	httpFetch: typeof httpFetch;
	mailFetch: typeof mailFetch;
	setBadge: (count: number | null) => void | Promise<void>;
	getPdfjs: () => Promise<typeof import("pdfjs-dist")>;
	updateCheck: typeof updateCheck;
	updateInstallFromCache: () => Promise<void>;
	/** Installs the update the last `updateCheck` downloaded and restarts the app; no-op when nothing is downloaded. */
	updateInstall: () => Promise<void>;
	/** Version of the installed desktop bundle (Tauri `getVersion()`); undefined outside the desktop app. */
	getAppVersion: () => Promise<string>;
	showLogs: () => void | Promise<void>;
}

export interface BackendDynamicModules {
	Cookie: typeof WebCookie | typeof TauriCookie | typeof NodeCookie | typeof DocportalCookie;
	initWasm: (corsProxy: string) => Promise<void>;
	svgToPng: (svg: string, size: ImageDimensions, scale: number) => Promise<Buffer>;
	getImageSizeFromImageData: (imageBuffer: Buffer, maxWidth?: number, maxHeight?: number) => Promise<ImageDimensions>;
	getImageFromDom: (tag: string, fitContent: boolean) => Promise<Buffer>;
	moveToTrash: (path: string) => Promise<void>;
	getDOMParser: () => DOMParser;
	getXMLSerializer: () => XMLSerializer;
	setSessionData: (key: string, data: string) => Promise<void>;
	pdfLoadFont: (fontPath: string) => Promise<ArrayBuffer>;
	getImageByPath: (options: GetImageByPathOptions) => Promise<GetImageByPathResult>;
	mermaidExtractText: (definition: string) => Promise<string[]>;
	getModulithSearchClient: ({
		cacheFileProvider,
		articleStorageFileProvider,
	}: {
		cacheFileProvider: FileProvider;
		articleStorageFileProvider: FileProvider;
	}) => Promise<ModulithSearchClient>;
	getResourceParseClient: () => Promise<ResourceParseClient>;
	getPdfjs: () => Promise<typeof import("pdfjs-dist")>;
	/** The desktop only: its own media module, which its player streams catalog videos from. */
	startInAppMedia?: () => Promise<InAppMedia>;
	/** Servers only: the media module a portal streams its readers' videos through; the CLI and tests have none. */
	createPortalMedia?: (logger: Logger) => Promise<PortalMedia | undefined>;
}
