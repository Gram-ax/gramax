import { GRAMAX_EDITOR_URL } from "@app/config/const";
import RouterPathProvider from "@core/RouterPath/RouterPathProvider";

export type ContentLinkTarget =
	| { kind: "empty" }
	| { kind: "internal"; path: string }
	| { kind: "external"; url: string; scheme: ContentLinkScheme }
	| { kind: "invalid" };

export type ContentLinkScheme = "https" | "http" | "tg" | "mailto";

export type ContentLinkOrigins = { locationOrigin?: string; webEditorOrigin?: string };

const EXTERNAL_SCHEMES: readonly string[] = ["https", "http", "tg", "mailto"];

const originOf = (url: string) => {
	try {
		return new URL(url).origin;
	} catch {
		return null;
	}
};

/** A link written with the editor's path opens the same article by the path of the read-only site. */
export const toReadOnlyTarget = (target: ContentLinkTarget): ContentLinkTarget => {
	if (target.kind !== "internal") return target;
	const rest = target.path.search(/[?#]/);
	const pathname = rest === -1 ? target.path : target.path.slice(0, rest);
	const tail = rest === -1 ? "" : target.path.slice(rest);
	return {
		kind: "internal",
		path: `${RouterPathProvider.getReadOnlyPathname(RouterPathProvider.getLogicPath(pathname))}${tail}`,
	};
};

export const parseContentLinkUrl = (input: string, origins: ContentLinkOrigins = {}): ContentLinkTarget => {
	const url = input.trim();
	if (!url) return { kind: "empty" };
	if (url.startsWith("/") && !url.startsWith("//")) return { kind: "internal", path: url };

	let parsed: URL;
	try {
		parsed = new URL(url);
	} catch {
		return { kind: "invalid" };
	}

	const scheme = parsed.protocol.slice(0, -1);
	if (!EXTERNAL_SCHEMES.includes(scheme)) return { kind: "invalid" };

	const own = [origins.locationOrigin, origins.webEditorOrigin, GRAMAX_EDITOR_URL]
		.filter((origin): origin is string => Boolean(origin))
		.map((origin) => originOf(origin));
	if ((scheme === "https" || scheme === "http") && own.includes(parsed.origin)) {
		return { kind: "internal", path: `${parsed.pathname}${parsed.search}${parsed.hash}` };
	}

	return { kind: "external", url, scheme: scheme as ContentLinkScheme };
};
