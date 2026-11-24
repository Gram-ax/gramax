import ConfluenceServerError from "@ext/confluence/core/server/logic/ConfluenceServerError";

export const normalizeConfluenceServerUrl = (value: string): string => {
	const input = value.trim();
	let url: URL;
	try {
		url = new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(input) ? input : `https://${input}`);
	} catch (error) {
		if (typeof error !== "object" || error === null || !("name" in error) || error.name !== "TypeError")
			throw error;
		throw new ConfluenceServerError("invalid-url");
	}
	if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) {
		throw new ConfluenceServerError("invalid-url");
	}
	return `${url.origin}${url.pathname.replace(/\/+$/, "")}`;
};

export const resolveConfluenceServerUrl = (domain: string, path: string): string => {
	const base = new URL(normalizeConfluenceServerUrl(domain));
	const context = base.pathname.replace(/\/+$/, "");
	const url = new URL(path, `${base.origin}${context}/`);
	if (url.origin !== base.origin) return url.toString();
	if (context && url.pathname !== context && !url.pathname.startsWith(`${context}/`)) {
		url.pathname = `${context}${url.pathname}`;
	}
	return url.toString();
};
