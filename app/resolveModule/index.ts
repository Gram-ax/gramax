/** biome-ignore-all lint/suspicious/noExplicitAny: idc */

import type DiffFileInput from "@components/Atoms/FileInput/DiffFileInput/DiffFileInputProps";
import type FileInput from "@components/Atoms/FileInput/FileInputProps";
import type useUrlImage from "@components/Atoms/Image/useUrlImage";
import type { Router } from "@core/Api/Router";
import type FileProvider from "@core/FileProvider/model/FileProvider";
import type ApiUrlCreator from "@core-ui/ApiServices/ApiUrlCreator";
import type { SignInErrorCode } from "@ext/enterpriseCommon/components/signIn/GesCloudSignInError";
import type {
	GetImageByPathOptions,
	GetImageByPathResult,
} from "@ext/markdown/elements/image/export/NextImageProcessor";
import type { PdfFileSaver } from "@ext/print/types";
import type { ResourceParseClient } from "@ext/serach/modulith/resourceParse/ResourceParseClient";
import type { ModulithSearchClient } from "@ext/serach/modulith/search/ModulithSearchClient";
import type { ImageDimensions } from "@ext/wordExport/options/WordTypes";
import type DocportalCookie from "apps/docportal/server/logic/DocportalCookie";
import type NextCookie from "apps/next/logic/NextCookie";
import type TauriCookie from "apps/tauri/src/cookie/TauriCookie";
import type useUrlObjectImage from "apps/web/src/hooks/useUrlObjectImage";
import type WebCookie from "apps/web/src/logic/WebCookie";
import type { httpFetch, mailFetch, updateCheck } from "../../apps/tauri/src/window/commands";
import type Link from "../../core/components/Atoms/Link";

export type { UpdateCheckResult } from "../../apps/tauri/src/window/commands";

export interface DynamicModules {
	Link: typeof Link;
	Router: any;
	Fetcher: any;
	useImage: typeof useUrlImage | typeof useUrlObjectImage;
	FileInput: FileInput;
	DiffFileInput: DiffFileInput;
	openInExplorer: (path: string) => void | Promise<void>;
	pdfFileSaver: () => PdfFileSaver | null;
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
}

export interface BackendDynamicModules {
	Cookie: typeof WebCookie | typeof TauriCookie | typeof NextCookie | typeof DocportalCookie;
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
}
