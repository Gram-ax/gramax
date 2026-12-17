/**
 * Key-name based secret masking, shared by every logging sink that serializes arbitrary objects.
 *
 * Spans capture call arguments and results as-is, and application objects reach the config
 * (`AppConfig.admin.password`, `AppConfig.portalAi.token`, `AppConfig.tokens.*`) through ordinary
 * fields — so a serializer that walks deep enough writes credentials into the log files.
 * Masking by key name is the only defense that holds without every call site remembering to opt out.
 *
 * It has one blind spot by construction: a credential passed as a bare positional parameter reaches the
 * encoder inside an array, where there is no key to match on. Such a call must set `omitArgs`; likewise
 * a call whose return value is or embeds a credential must set `omitResult`.
 *
 * The same goes for what identifies a person or what they wrote: a log explains what happened, not to whom,
 * and never carries the text of an article or a comment. File and catalog names stay — they locate a failure.
 */

export const REDACTED = "<redacted>";

/** Substrings that mark a property as credential-bearing. Matched against the normalized key. */
const SECRET_KEY_PARTS = [
	"password",
	"passwd",
	"passphrase",
	"secret",
	"token",
	"apikey",
	"accesskey",
	"privatekey",
	"credential",
	"authorization",
	"cookie",
	"sessionid",
	"onetimecode",
];

const normalize = (key: string): string => key.toLowerCase().replace(/[^a-z0-9]/g, "");

/**
 * True when a property under this name may hold a credential and its whole subtree must be masked.
 * Deliberately broad: masking a harmless `tokens` array costs a line of log detail, leaking
 * `ADMIN_PASSWORD` costs the installation.
 */
export const isSecretKey = (key: string): boolean => {
	const normalized = normalize(key);
	return SECRET_KEY_PARTS.some((part) => normalized.includes(part));
};

const PERSONAL_KEY_PARTS = ["email", "mail", "phone", "username", "fullname", "displayname", "authorname"];
const PERSONAL_KEYS = new Set(["user", "author", "committer", "login"]);
const USER_TEXT_KEYS = new Set(["content", "text", "markdown", "html", "body", "prompt", "commitmessage"]);
/** Text the program wrote about a failure: without it a log does not say why the client's app died. */
const DIAGNOSTIC_KEYS = new Set([
	"error",
	"errormessage",
	"stack",
	"stacktrace",
	// What `span.recordException` writes into an event's attributes.
	"exceptionmessage",
	"exceptionstacktrace",
	"exceptiontype",
]);

const MAX_NAME_LENGTH = 512;
const MAX_LINE_LENGTH = 80;

// Names of folders and files have spaces too: a string that names a file is a path, however long.
const PATH = /^(?:\/|~\/|\.{1,2}\/|[A-Za-z]:[\\/])|^[^\s/]+\/.*\.\w{1,8}$/;

/** A path, an id or a hash stays readable; prose does not, whatever parameter carried it. */
const looksLikeUserText = (value: string): boolean =>
	value.length > MAX_NAME_LENGTH ||
	value.includes("\n") ||
	(value.length > MAX_LINE_LENGTH && /\s/.test(value) && !PATH.test(value));

const DESCRIBED_TEXT = /^<text \d+ chars>$/;
const describeText = (value: string): string => (DESCRIBED_TEXT.test(value) ? value : `<text ${value.length} chars>`);

// No lookbehind: a WKWebView older than Safari 16.4 fails to parse the whole bundle on one.
const SENSITIVE_PATTERNS: [RegExp, string][] = [
	[/(\w+:\/\/)[^/\s@"']+@/g, `$1${REDACTED}@`],
	[/([?&][\w-]*(?:token|ticket|secret|password|key)=)[^&\s"']+/gi, `$1${REDACTED}`],
	[/\b(Bearer|Basic)\s+[\w+/=.-]{10,}/g, `$1 ${REDACTED}`],
	[/\b(?:glpat-|ghp_|gho_|ghu_|ghs_|github_pat_|xox[bp]-)[\w-]{8,}/g, REDACTED],
	[/\beyJ[\w-]{10,}\.[\w-]{10,}\.[\w-]{5,}/g, REDACTED],
	[/"(userName|username|userEmail|email|mail|authorName|authorEmail)"(\s*:\s*)"[^"]*"/g, `"$1"$2"${REDACTED}"`],
	[/\b(?!git@)[\w.%+-]+@[\w-]+(?:\.[\w-]+)*\.[A-Za-z]{2,}/g, "<email>"],
	[/(^|[^\w.-])\/(?:Users|home)\/[^/\s"'\\]+/g, "$1~"],
	[/(^|[^\w.-])[A-Za-z]:\\+Users\\+[^\\\s"']+/g, "$1~"],
];

/** Removes what is sensitive wherever it sits in a text: an error message embeds arguments, paths and URLs. */
export const scrubText = (text: string): string =>
	SENSITIVE_PATTERNS.reduce((scrubbed, [pattern, replacement]) => scrubbed.replace(pattern, replacement), text);

export const sanitizeString = (value: string): string =>
	looksLikeUserText(value) ? describeText(value) : scrubText(value);

/** What a value under this key turns into, or `undefined` when the key says nothing about it. */
export const maskByKey = (key: string, value: unknown): string | undefined => {
	if (value === null || value === undefined) return undefined;
	const normalized = normalize(key);
	if (PERSONAL_KEYS.has(normalized) || PERSONAL_KEY_PARTS.some((part) => normalized.includes(part))) return REDACTED;
	if (USER_TEXT_KEYS.has(normalized)) return typeof value === "string" ? describeText(value) : REDACTED;
	if (DIAGNOSTIC_KEYS.has(normalized) && typeof value === "string") return scrubText(value);
	return undefined;
};

// `args` and `result` are stored as JSON text, so an article is one string inside another.
const sanitizeSerialized = (value: string): string | undefined => {
	if (value[0] !== "[" && value[0] !== "{") return undefined;
	try {
		return JSON.stringify(sanitizeValue(JSON.parse(value)));
	} catch {
		return undefined;
	}
};

const sanitizeValue = (value: unknown, key = ""): unknown => {
	if (isSecretKey(key)) return REDACTED;
	const masked = maskByKey(key, value);
	if (masked !== undefined) return masked;
	if (typeof value === "string") return sanitizeSerialized(value) ?? sanitizeString(value);
	if (Array.isArray(value)) return value.map((item) => sanitizeValue(item));
	if (value === null || typeof value !== "object") return value;
	return Object.fromEntries(Object.entries(value).map(([k, v]) => [scrubText(k), sanitizeValue(v, k)]));
};

/** For a line already on disk: a file from an older version was written before any of the above existed. */
export const sanitizeLogLine = (line: string): string => {
	try {
		return JSON.stringify(sanitizeValue(JSON.parse(line)));
	} catch {
		return sanitizeString(line);
	}
};
