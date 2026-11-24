/** biome-ignore-all lint/suspicious/noExplicitAny: idc */

import xmldom from "@xmldom/xmldom";
import type { BackendDynamicModules } from "..";
import NodeCookie from "./node/NodeCookie";
import NodeGetImageFromDom from "./node/NodeGetImageFromDom";
import NodeGetImageSizeFromImageData from "./node/NodeGetImageSizeFromImageData";
import NodeSvgToPng from "./node/NodeSvgToPng";
import "@ext/pdfExport/fontLoaders/cliLoadFont";
import { cliLoadFont } from "@ext/pdfExport/fontLoaders/cliLoadFont";
import { getPdfjs } from "./node/getPdfjs";
import { mermaidExtractText } from "./node/mermaidExtractText";
import NodeGetImageByPath from "./node/NodeGetImageByPath";
import { TestWorkerResourceParseClient } from "./node/search/TestResourceParseWorkerClient";
import { TestWorkerModulithSearchClient } from "./node/search/TestWorkerModulithSearchClient";

export const getCliModules = (): Promise<BackendDynamicModules> => {
	return Promise.resolve({
		Cookie: NodeCookie,
		initWasm: () => Promise.resolve(),
		svgToPng: NodeSvgToPng,
		getImageSizeFromImageData: NodeGetImageSizeFromImageData,
		getImageFromDom: NodeGetImageFromDom,
		moveToTrash: () => Promise.resolve(),
		getDOMParser: () => new xmldom.DOMParser() as any,
		getXMLSerializer: () => new xmldom.XMLSerializer() as any,
		setSessionData: () => Promise.resolve(),
		pdfLoadFont: cliLoadFont(),
		getImageByPath: NodeGetImageByPath,
		mermaidExtractText,
		getModulithSearchClient: async ({ cacheFileProvider, articleStorageFileProvider }) =>
			await TestWorkerModulithSearchClient.create({ cacheFileProvider, articleStorageFileProvider }),
		getResourceParseClient: async () => await TestWorkerResourceParseClient.create(),
		getPdfjs,
		createPortalMedia: () => Promise.resolve(undefined),
	});
};

let modules: BackendDynamicModules | null = null;

export const initBackendModules = async (): Promise<void> => {
	if (modules) return;
	modules = await getCliModules();
};

const resolveBackendModule = <K extends keyof BackendDynamicModules>(name: K): BackendDynamicModules[K] => {
	const module = modules?.[name];
	if (!module) throw new Error(`module ${name} not found`);
	return module;
};

export default resolveBackendModule;
