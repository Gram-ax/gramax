const FORBIDDEN_ELEMENTS = new Set([
	"script",
	"iframe",
	"object",
	"embed",
	"applet",
	"frame",
	"frameset",
	"base",
	"meta",
	"link",
	"portal",
	"audio",
	"video",
	"canvas",
	"form",
]);

const ANIMATION_ELEMENTS = new Set(["animate", "set", "animatetransform", "animatemotion", "mpath"]);

const URL_ATTRIBUTES = new Set(["href", "src", "action", "formaction", "data"]);

const SAFE_DATA_IMAGE_RE = /^data:image\/(?:png|jpe?g|gif|webp|bmp|avif)(?:;|\s*,)/i;
const NUMERIC_LENGTH_RE = /^\s*(\d+(?:\.\d+)?)\s*(?:px)?\s*$/i;
const CSS_IMPORT_RE = /@import\b[^;]*;?/gi;

const stripControlAndSpace = (value: string): string => {
	let result = "";
	for (let i = 0; i < value.length; i++) {
		if (value.charCodeAt(i) > 0x20) result += value[i];
	}
	return result;
};

const isUnsafeUrl = (value: string, tagName: string, localName: string): boolean => {
	// Strip ASCII control characters and whitespace that browsers ignore before URI schemes.
	const normalized = stripControlAndSpace(value).toLowerCase();
	if (normalized.startsWith("javascript:") || normalized.startsWith("vbscript:")) return true;
	if (normalized.startsWith("data:") && !SAFE_DATA_IMAGE_RE.test(normalized)) return true;
	if (tagName === "use" && localName === "href" && !normalized.startsWith("#")) {
		return true;
	}
	return false;
};

const parsePixelLength = (value: string | null): number | null => {
	if (!value) return null;
	const match = NUMERIC_LENGTH_RE.exec(value);
	if (!match) return null;
	const num = Number(match[1]);
	return Number.isFinite(num) && num > 0 ? num : null;
};

const sanitizeElementAttributes = (element: Element, tagName: string): void => {
	const attrs = Array.from(element.attributes);
	for (const attr of attrs) {
		const localName = attr.localName.toLowerCase();
		if (localName.startsWith("on")) {
			element.removeAttributeNode(attr);
			continue;
		}
		if (URL_ATTRIBUTES.has(localName) && isUnsafeUrl(attr.value, tagName, localName)) {
			element.removeAttributeNode(attr);
		}
	}
};

export const parseAndSanitizeSvg = (raw: string): SVGSVGElement | null => {
	if (!raw || typeof DOMParser === "undefined") return null;

	const doc = new DOMParser().parseFromString(raw, "image/svg+xml");
	if (doc.querySelector("parsererror")) return null;

	const root = doc.documentElement;
	if (root?.localName.toLowerCase() !== "svg") return null;

	// Embedded draw.io mxfile metadata is read from the raw resource buffer when editing, not from the rendered DOM.
	root.removeAttribute("content");
	sanitizeElementAttributes(root, "svg");

	const descendants = Array.from(root.querySelectorAll("*"));
	for (const el of descendants) {
		if (!el.parentNode) continue;
		const tagName = el.localName.toLowerCase();
		if (FORBIDDEN_ELEMENTS.has(tagName)) {
			el.remove();
			continue;
		}
		if (ANIMATION_ELEMENTS.has(tagName)) {
			const rawTargetAttr = (el.getAttribute("attributeName") ?? "").trim().toLowerCase();
			const targetAttr = rawTargetAttr.split(":").pop() ?? "";
			if (targetAttr.startsWith("on") || URL_ATTRIBUTES.has(targetAttr)) {
				el.remove();
				continue;
			}
		}
		if (tagName === "style" && el.textContent) {
			el.textContent = el.textContent.replace(CSS_IMPORT_RE, "");
		}
		sanitizeElementAttributes(el, tagName);
	}

	if (!root.hasAttribute("viewBox")) {
		const width = parsePixelLength(root.getAttribute("width"));
		const height = parsePixelLength(root.getAttribute("height"));
		if (width && height) {
			root.setAttribute("viewBox", `0 0 ${width} ${height}`);
		}
	}

	// The shadow host carries role="img"; hide the inner <svg> from the accessibility tree to avoid duplicate img roles.
	root.setAttribute("aria-hidden", "true");

	return root as unknown as SVGSVGElement;
};

export const sanitizeSvgMarkup = (raw: string): string | null => {
	const svg = parseAndSanitizeSvg(raw);
	if (!svg || typeof XMLSerializer === "undefined") return null;
	return new XMLSerializer().serializeToString(svg);
};
