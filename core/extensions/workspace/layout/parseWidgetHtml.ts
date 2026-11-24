import { isEmbeddableAddress } from "./isEmbeddableAddress";
import { MAX_WIDGET_HTML_SIZE } from "./validation";

const IFRAME_TAG = /<iframe\b[^>]{0,2048}>/gi;
const SRC_ATTRIBUTE = /\ssrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i;
const SCRIPT_STYLE_OR_FRAME = /<(script|style|iframe)\b/gi;
const TAG = /<[^>]{0,2048}>/g;

export type WidgetHtml =
	| { kind: "empty" }
	| { kind: "frame"; src: string }
	| { kind: "html"; html: string }
	| { kind: "invalid" };

const iframeAddress = (tag: string): string => {
	const [, double, single, bare] = tag.match(SRC_ATTRIBUTE) ?? [];
	return (double ?? single ?? bare ?? "").replace(/&amp;/g, "&");
};

/** Text a reader would see next to the frame; markup, scripts and styles around an embed snippet do not count. */
const hasVisibleText = (html: string) => {
	let visible = "";
	let offset = 0;
	const lower = html.toLowerCase();
	for (const match of html.matchAll(SCRIPT_STYLE_OR_FRAME)) {
		if (match.index < offset) continue;
		visible += html.slice(offset, match.index);
		const end = lower.indexOf(`</${match[1].toLowerCase()}>`, match.index + match[0].length);
		if (end === -1) return visible.replace(TAG, "").trim() !== "";
		offset = end + match[1].length + 3;
	}
	return (visible + html.slice(offset)).replace(TAG, "").trim() !== "";
};

/**
 * The one `<iframe>` of the code becomes a frame on the card itself: nested in the sandboxed
 * document, a player inherits its opaque origin and loses the referrer, and YouTube, Miro or Figma break.
 * Text next to the iframe keeps the code an HTML widget: the frame would swallow it silently.
 */
export const parseWidgetHtml = (raw: string): WidgetHtml => {
	if (raw.length > MAX_WIDGET_HTML_SIZE) return { kind: "invalid" };
	const html = raw.trim();
	if (!html) return { kind: "empty" };

	const iframes = html.match(IFRAME_TAG) ?? [];
	if (iframes.length > 1) return { kind: "invalid" };
	if (iframes.length && hasVisibleText(html)) return { kind: "html", html };

	if (!iframes.length) return { kind: "html", html };
	const src = iframeAddress(iframes[0]);
	return isEmbeddableAddress(src) ? { kind: "frame", src } : { kind: "invalid" };
};
