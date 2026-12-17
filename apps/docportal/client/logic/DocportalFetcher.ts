/** biome-ignore-all lint/suspicious/noExplicitAny: idc */

import type Url from "@core-ui/ApiServices/Types/Url";
import NetworkError from "@ext/errorHandlers/network/NetworkError";
import LocalizerModule from "@ext/localization/core/Localizer";
import { getCachedSetting } from "@ext/settings/logic/cachedSettingsStore";

type DocportalResponse = Response & { buffer: () => Promise<Buffer> };

const getResponseMock = () => {
	return {
		ok: true,
		status: 200,
		headers: new Headers(),
		body: null,
		buffer: async () => Buffer.from([]),
		json: async () => ({}),
		text: async () => "",
		arrayBuffer: async () => new Uint8Array(),
		clone: () => getResponseMock(),
		redirect: () => {},
		redirected: false,
		statusText: "OK",
		toString: () => "OK",
	} as unknown as DocportalResponse;
};

const DocportalFetcher = async (
	url: Url,
	body?: BodyInit,
	mime?: any,
	method?: any,
	notifyErrorOrSignal?: boolean | AbortSignal,
	_onDidCommand?: (command: string, args: object, result: unknown) => void,
	signal?: AbortSignal,
): Promise<DocportalResponse> => {
	if (typeof window === "undefined") return getResponseMock();
	let pathname = "";

	if (!url?.basePath) pathname = window.location.pathname;
	else pathname = window.location.pathname.replace(url.basePath, "");

	const l = LocalizerModule.extract(pathname);
	const headers = {
		"Content-Type": mime,
		"x-gramax-ui-language": getCachedSetting("general.language"),
		"x-gramax-theme": getCachedSetting("general.theme"),
		"x-gramax-language": l,
	};

	const init: RequestInit = { headers };
	if (body) {
		init.method = method;
		init.body = body;
	}
	const requestSignal = signal ?? (typeof notifyErrorOrSignal === "object" ? notifyErrorOrSignal : undefined);
	if (requestSignal) init.signal = requestSignal;
	const requestUrl = url.toString();
	let res: Response;
	try {
		res = await fetch(requestUrl, init);
	} catch (error) {
		if (!(error instanceof TypeError)) throw error;
		const networkError = new NetworkError();
		networkError.cause = error;
		throw networkError;
	}

	(res as any).buffer = async () => Buffer.from(await res.arrayBuffer());
	return res as any;
};

export default DocportalFetcher;
