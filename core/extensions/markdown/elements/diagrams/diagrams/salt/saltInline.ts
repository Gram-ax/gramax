/**
 * Text of one Salt cell -> closed, safe HTML. The cell may mix Creole (`<color:red>`, `**bold**`), Salt icons
 * (`<&pencil>`, `<img:https://…>`) and HTML from the whitelist. Every element is kept on a stack and closed at the
 * end of the cell, so a stray `<textarea>` cannot swallow the page after the mockup.
 */

const TEXT_TAGS = ["b", "i", "u", "s", "em", "strong", "small", "mark", "kbd", "code", "sub", "sup", "span", "a"];
const BLOCK_TAGS = ["div", "p", "ul", "ol", "li", "progress", "meter", "select", "option", "textarea", "button"];
const VOID_TAGS = new Set(["br", "hr", "img", "input"]);
const TAGS = new Set([...TEXT_TAGS, ...BLOCK_TAGS, ...VOID_TAGS]);
const NO_NESTING = new Set(["a", "button", "p", "option", "select", "textarea"]);

const ATTRS = new Set(
	"class style title href src alt width height value min max low high optimum type placeholder checked disabled selected rows".split(
		" ",
	),
);
const BOOLEAN_ATTRS = new Set(["checked", "disabled", "selected"]);
/** Attributes that fetch or navigate belong to one tag each: `src` on an input would load an image past the rule. */
const ATTR_TAGS = new Map([
	["src", "img"],
	["href", "a"],
]);
const THEME_CLASSES = new Set(["error", "warning", "success", "muted"]);
const CSS_PROPERTIES = new Set(
	`color background background-color font-weight font-style font-size font-family text-decoration text-align
	vertical-align white-space opacity line-height letter-spacing text-transform display gap
	width min-width max-width height min-height max-height
	margin margin-top margin-right margin-bottom margin-left padding padding-top padding-right padding-bottom padding-left
	border border-top border-right border-bottom border-left border-color border-width border-style border-radius`.split(
		/\s+/,
	),
);
const CSS_FUNCTIONS = new Set(["rgb", "rgba", "hsl", "hsla", "var", "calc"]);
const HREF_SCHEMES = new Set(["http", "https", "mailto"]);
const INPUT_TYPES = new Set(
	"text password email number search tel url date time checkbox radio range color".split(" "),
);
const MAX_DEPTH = 32;

const SALT_COLORS = new Map([
	["red", "error"],
	["green", "success"],
	["blue", "info"],
	["orange", "warning"],
	["yellow", "warning"],
	["gray", "muted"],
	["grey", "muted"],
]);

const ICONS = new Map([
	["plus", "+"],
	["minus", "−"],
	["x", "×"],
	["check", "✓"],
	["chevron-bottom", "▾"],
	["chevron-top", "▴"],
	["chevron-left", "‹"],
	["chevron-right", "›"],
	["caret-bottom", "▾"],
	["caret-right", "▸"],
	["arrow-left", "←"],
	["arrow-right", "→"],
	["arrow-top", "↑"],
	["arrow-bottom", "↓"],
	["pencil", "✎"],
	["magnifying-glass", "⌕"],
	["cog", "⚙"],
	["media-play", "▸"],
	["star", "☆"],
	["heart", "♡"],
	["trash", "🗑"],
	["envelope-closed", "✉"],
	["bell", "🔔"],
	["lock-locked", "🔒"],
	["home", "⌂"],
	["person", "👤"],
	["menu", "≡"],
	["info", "ℹ"],
	["warning", "⚠"],
	["question-mark", "?"],
	["calendar", "📅"],
	["clock", "🕒"],
	["paperclip", "📎"],
	["link-intact", "🔗"],
	["document", "📄"],
	["folder", "📁"],
]);

const NAMED_ENTITIES = new Map([
	["amp", "&"],
	["lt", "<"],
	["gt", ">"],
	["quot", '"'],
	["apos", "'"],
	["colon", ":"],
	["tab", "\t"],
	["newline", "\n"],
	["lpar", "("],
	["rpar", ")"],
	["sol", "/"],
	["bsol", "\\"],
	["period", "."],
	["comma", ","],
	["nbsp", "\u00a0"],
	["laquo", "«"],
	["raquo", "»"],
	["mdash", "—"],
	["ndash", "–"],
	["hellip", "…"],
	["copy", "©"],
	["reg", "®"],
	["trade", "™"],
	["bull", "•"],
	["middot", "·"],
	["times", "×"],
	["minus", "−"],
	["rarr", "→"],
	["larr", "←"],
]);

export const escapeText = (text: string): string =>
	text
		.replace(/&(?!(?:#\d{1,7}|#x[\da-f]{1,6}|[a-z][a-z\d]{1,31});)/gi, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;");

const escapeAttr = (value: string): string =>
	value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const fromCodePoint = (code: number): string => (code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "�");

/** Browsers decode `&#106` without the semicolon too, so the check has to see what the browser will see. */
export const decodeEntities = (value: string): string =>
	value.replace(/&(?:#x([\da-f]{1,6});?|#(\d{1,7});?|([a-z]{2,8});)/gi, (match, hex, dec, name) => {
		if (hex) return fromCodePoint(Number.parseInt(hex, 16));
		if (dec) return fromCodePoint(Number.parseInt(dec, 10));
		return NAMED_ENTITIES.get(name.toLowerCase()) ?? match;
	});

const withoutControls = (value: string): string =>
	[...value]
		.filter((char) => char.charCodeAt(0) > 0x20 && (char.charCodeAt(0) < 0x7f || char.charCodeAt(0) > 0x9f))
		.join("");

const safeUrl = (raw: string, kind: "href" | "src"): string | null => {
	const url = withoutControls(decodeEntities(raw));
	const scheme = /^([a-z][a-z\d+.-]*):/i.exec(url)?.[1]?.toLowerCase();
	if (kind === "src") return scheme === "https" || /^data:image\//i.test(url) ? url : null;
	if (!scheme) return url;
	return HREF_SCHEMES.has(scheme) ? url : null;
};

const decodeCss = (value: string): string =>
	value
		// An unclosed comment runs to the end, as in a browser, and is read once rather than from every `/*` in it.
		.replace(/\/\*[\s\S]*?(?:\*\/|$)/g, "")
		.replace(/\\([\da-f]{1,6})\s?/gi, (_, hex) => fromCodePoint(Number.parseInt(hex, 16)))
		.replace(/\\\n/g, "")
		.replace(/\\(.)/g, "$1");

const isSafeCssValue = (value: string): boolean => {
	if (/[<>\\]|expression|@import|javascript:|url\s*\(/i.test(value)) return false;
	// A name is read from the start of its word only: from inside it the search would go over the rest again.
	return [...value.matchAll(/(?<![a-z-])([a-z-]+)\s*\(/gi)].every(([, fn]) => CSS_FUNCTIONS.has(fn.toLowerCase()));
};

const safeStyle = (raw: string): string | null => {
	const declarations = decodeCss(decodeEntities(raw))
		.split(";")
		.map((declaration) => {
			const colon = declaration.indexOf(":");
			if (colon === -1) return null;
			const property = declaration.slice(0, colon).trim().toLowerCase();
			const value = declaration.slice(colon + 1).trim();
			return CSS_PROPERTIES.has(property) && value && isSafeCssValue(value) ? `${property}:${value}` : null;
		})
		.filter(Boolean);
	return declarations.length ? declarations.join(";") : null;
};

const safeAttr = (name: string, raw: string): string | null => {
	switch (name) {
		case "href":
		case "src":
			return safeUrl(raw, name);
		case "style":
			return safeStyle(raw);
		case "class": {
			const classes = decodeEntities(raw)
				.split(/\s+/)
				.filter((name) => THEME_CLASSES.has(name));
			return classes.length ? classes.join(" ") : null;
		}
		case "width":
		case "height":
			return /^\d{1,4}(px|%|em)?$/.test(raw.trim()) ? raw.trim() : null;
		case "rows":
			return /^\d{1,3}$/.test(raw.trim()) ? raw.trim() : null;
		case "type":
			return INPUT_TYPES.has(raw.trim().toLowerCase()) ? raw.trim().toLowerCase() : null;
		default:
			return decodeEntities(raw);
	}
};

const ATTRIBUTE = /\s*([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/y;

const readAttrs = (tag: string, source: string): string => {
	let attrs = "";
	ATTRIBUTE.lastIndex = 0;
	for (let match = ATTRIBUTE.exec(source); match; match = ATTRIBUTE.exec(source)) {
		const name = match[1].toLowerCase();
		if (!ATTRS.has(name) || (ATTR_TAGS.has(name) && ATTR_TAGS.get(name) !== tag)) continue;
		if (BOOLEAN_ATTRS.has(name)) {
			attrs += ` ${name}`;
			continue;
		}
		const value = safeAttr(name, match[2] ?? match[3] ?? match[4] ?? "");
		if (value !== null) attrs += ` ${name}="${escapeAttr(value)}"`;
	}
	return attrs;
};

/** Long enough for a data: image; a tag scan stops at the next `<` anyway, so this does not cost time. */
const MAX_TAG_LENGTH = 65_536;
/** The name and everything up to `>` in one pass; whether that rest is attributes is decided by `tagAttrs`. */
const HTML_TAG = /<(\/?)([a-z][a-z\d]*)(?![a-z\d])([^<>]*)>/iy;
/** `<b>`, `<br/>`, `<a href="…">`, `<img src=… />` have attributes; `<b"x">`, `<b/ >` are text. */
const tagAttrs = (rest: string): string | null => {
	if (rest !== "" && rest !== "/" && !/^\s/.test(rest)) return null;
	return rest.endsWith("/") ? rest.slice(0, -1) : rest;
};
const CREOLE_OPEN = /<(color|back):#?([a-z\d]{1,32})>|<size:(\d{1,3})>/iy;
const CREOLE_CLOSE = /<\/(color|back|size)>/iy;
const ICON = /<&([a-z\d-]{1,40})>/iy;
const SALT_IMAGE = /<img:([^\s<>{}]{1,65536})(?:\{[^<>{}]*\})?>/iy;
const TEXTAREA_END = /<\/textarea\s*>/gi;
const TOGGLES = new Map([
	["**", "b"],
	["//", "i"],
	["__", "u"],
	['""', "code"],
]);

interface Element {
	/** What closes it: the tag name, a Creole kind (`color`, `back`, `size`) or a toggle (`**`). */
	key: string;
	close: string;
}

const colorTag = (kind: string, value: string): string => {
	const theme = SALT_COLORS.get(value.toLowerCase());
	if (theme) return `<span class="salt-${kind === "color" ? "c" : "b"}-${theme}">`;
	const css = /^[\da-f]{3}$|^[\da-f]{6}$|^[\da-f]{8}$/i.test(value) ? `#${value}` : value.toLowerCase();
	return `<span style="${kind === "color" ? "color" : "background-color"}:${css}">`;
};

/** Cell text -> HTML in which every element opened here is closed here, in reverse order. */
const saltInline = (text: string): string => {
	let html = "";
	let plain = "";
	const stack: Element[] = [];
	const counts = new Map<string, number>();
	let nextGt = -1;

	const isOpen = (key: string) => (counts.get(key) ?? 0) > 0;
	const pop = () => {
		const element = stack.pop();
		counts.set(element.key, counts.get(element.key) - 1);
		html += element.close;
	};

	const flush = () => {
		html += escapeText(plain);
		plain = "";
	};
	/** Deeper than MAX_DEPTH the markup stays text: the stack, and every look into it, stays short. */
	const open = (key: string, tag: string, close: string): boolean => {
		if (stack.length >= MAX_DEPTH) return false;
		flush();
		html += tag;
		stack.push({ key, close });
		counts.set(key, (counts.get(key) ?? 0) + 1);
		return true;
	};
	const closeTo = (key: string): boolean => {
		if (!isOpen(key)) return false;
		flush();
		while (stack.at(-1).key !== key) pop();
		pop();
		return true;
	};
	const findGt = (from: number): number => {
		if (nextGt !== -2 && nextGt < from) nextGt = text.indexOf(">", from);
		if (nextGt === -1) nextGt = -2;
		return nextGt === -2 ? -1 : nextGt;
	};
	const matchAt = (pattern: RegExp, at: number): RegExpExecArray | null => {
		pattern.lastIndex = at;
		return pattern.exec(text);
	};

	const inList = () => isOpen("ul") || isOpen("ol");
	/** A browser moves or closes these by its own rules, which could reach past the cell. Out of place they are text. */
	const isOutOfPlace = (name: string) =>
		(isOpen("select") && name !== "option" && name !== "select") ||
		(name === "option" && !isOpen("select")) ||
		(name === "li" && !inList());

	/** Returns false when the tag stays text. */
	const htmlTag = (match: RegExpExecArray): boolean => {
		const [, slash, rawName, rest] = match;
		const name = rawName.toLowerCase();
		const attrs = tagAttrs(rest);
		if (attrs === null || isOutOfPlace(name)) return false;
		if (slash) return closeTo(name);
		if (NO_NESTING.has(name)) closeTo(name);
		if (name === "li" && stack.findLast((element) => /^(ul|ol|li)$/.test(element.key))?.key === "li") closeTo("li");
		const tag = `<${name}${readAttrs(name, attrs)}>`;
		if (!VOID_TAGS.has(name)) return open(name, tag, `</${name}>`);
		flush();
		html += tag;
		return true;
	};

	/** A textarea holds text only: everything up to its closing tag is its value, markup included. */
	const textarea = (from: number): number => {
		TEXTAREA_END.lastIndex = from;
		const end = TEXTAREA_END.exec(text);
		plain += end ? text.slice(from, end.index) : text.slice(from);
		closeTo("textarea");
		return end ? end.index + end[0].length : text.length;
	};

	/** Reads the `<…>` at `at` and returns where reading goes on, or `at` when it is not a tag. */
	const readAngle = (at: number): number => {
		const gt = findGt(at);
		if (gt === -1 || gt - at > MAX_TAG_LENGTH) return at;

		const creole = matchAt(CREOLE_OPEN, at);
		if (creole) {
			const [whole, kind, value, size] = creole;
			const opened = size
				? open("size", `<span style="font-size:${Math.min(48, Math.max(8, Number(size)))}px">`, "</span>")
				: open(kind.toLowerCase(), colorTag(kind.toLowerCase(), value), "</span>");
			if (!opened) plain += whole;
			return at + whole.length;
		}
		const creoleClose = matchAt(CREOLE_CLOSE, at);
		if (creoleClose) {
			if (!closeTo(creoleClose[1].toLowerCase())) plain += creoleClose[0];
			return at + creoleClose[0].length;
		}
		const icon = matchAt(ICON, at);
		if (icon) {
			flush();
			html += `<span class="salt-icon">${escapeText(ICONS.get(icon[1].toLowerCase()) ?? "•")}</span>`;
			return at + icon[0].length;
		}
		const image = matchAt(SALT_IMAGE, at);
		if (image) {
			const src = safeUrl(image[1], "src");
			if (src) {
				flush();
				html += `<img src="${escapeAttr(src)}" alt="">`;
			} else plain += image[0];
			return at + image[0].length;
		}
		const tag = matchAt(HTML_TAG, at);
		if (!tag || !TAGS.has(tag[2].toLowerCase()) || !htmlTag(tag)) return at;
		const next = at + tag[0].length;
		return tag[2].toLowerCase() === "textarea" && !tag[1] ? textarea(next) : next;
	};

	let i = 0;
	while (i < text.length) {
		const char = text[i];
		const pair = text.slice(i, i + 2);

		if (char === "<") {
			const next = readAngle(i);
			if (next > i) {
				i = next;
				continue;
			}
			plain += char;
			i++;
			continue;
		}

		const toggle = TOGGLES.get(pair);
		if (toggle && !(pair === "//" && text[i - 1] === ":")) {
			if (!closeTo(pair) && !open(pair, `<${toggle}>`, `</${toggle}>`)) plain += pair;
			i += 2;
			continue;
		}

		plain += char;
		i++;
	}

	flush();
	while (stack.length) pop();
	return html;
};

export default saltInline;
