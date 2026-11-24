/** biome-ignore-all lint/suspicious/noExplicitAny: idc */
import { nextLoadFont } from "@ext/pdfExport/fontLoaders/loadFontBuffer";
import xmldom from "@xmldom/xmldom";
import DocportalCookie from "../../../apps/docportal/server/logic/DocportalCookie";
import { BunResourceParseWorkerClient } from "../../../apps/docportal/server/search/modulith/BunResourceParseWorkerClient";
import { BunWorkerModulithSearchClient } from "../../../apps/docportal/server/search/modulith/BunWorkerModulithSearchClient";
import type { BackendDynamicModules } from "..";
import { getPdfjs } from "./node/getPdfjs";
import { mermaidExtractText } from "./node/mermaidExtractText";
import NodeGetImageByPath from "./node/NodeGetImageByPath";
import NodeGetImageFromDom from "./node/NodeGetImageFromDom";
import NodeGetImageSizeFromImageData from "./node/NodeGetImageSizeFromImageData";
import NodeSvgToPng from "./node/NodeSvgToPng";

export const getDocportalModules = (): Promise<BackendDynamicModules> => {
	return Promise.resolve({
		Cookie: DocportalCookie,
		initWasm: () => Promise.resolve(),
		svgToPng: NodeSvgToPng,
		getImageSizeFromImageData: NodeGetImageSizeFromImageData,
		getImageFromDom: NodeGetImageFromDom,
		moveToTrash: () => Promise.resolve(),
		getDOMParser: () => new xmldom.DOMParser() as any,
		getXMLSerializer: () => new xmldom.XMLSerializer() as any,
		setSessionData: () => Promise.resolve(),
		pdfLoadFont: nextLoadFont(),
		getImageByPath: NodeGetImageByPath,
		mermaidExtractText,
		getModulithSearchClient: async ({ cacheFileProvider, articleStorageFileProvider }) =>
			await BunWorkerModulithSearchClient.create({ cacheFileProvider, articleStorageFileProvider }),
		getResourceParseClient: async () => await BunResourceParseWorkerClient.create(),
		getPdfjs,
		createPortalMedia: async (logger) => (await import("@ext/media/logic/createPortalMedia")).default(logger),
	});
};

let modules: BackendDynamicModules | null = null;

export const initBackendModules = async (): Promise<void> => {
	if (modules) return;
	modules = await getDocportalModules();
};

const resolveBackendModule = <K extends keyof BackendDynamicModules>(name: K): BackendDynamicModules[K] => {
	const module = modules?.[name];
	if (!module) throw new Error(`module ${name} not found`);
	return module;
};

export default resolveBackendModule;
