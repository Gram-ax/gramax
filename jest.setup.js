const { cancelAnimationFrame, requestAnimationFrame } = require("request-animation-frame-polyfill");
const { TextEncoder, TextDecoder } = require("util");
const { deserialize, serialize } = require("v8");

global.TextEncoder = TextEncoder;
global.TextDecoder = TextDecoder;

// jest-environment-jsdom 29 / jsdom 20 doesn't expose Node's structuredClone global.
if (typeof globalThis.structuredClone === "undefined") {
	globalThis.structuredClone = (val) => deserialize(serialize(val));
}

// jsdom 20 has no Web Crypto digest, which browsers, Tauri and Node all have.
if (!globalThis.crypto?.subtle) {
	Object.defineProperty(globalThis, "crypto", { value: require("crypto").webcrypto, configurable: true });
}

// jsdom's `window` is unforgeable: the plain assignment that used to stand here never took
// effect (silently, in sloppy mode) and under bun it throws instead. Replacing it outright is
// not the fix — react-dom reads `window.HTMLIFrameElement` on every commit. Stub only when
// there is no window at all.
if (typeof global.window === "undefined") {
	Object.defineProperty(global, "window", {
		value: { requestAnimationFrame, cancelAnimationFrame },
		writable: true,
		configurable: true,
	});
}

Object.defineProperty(window, "matchMedia", {
	writable: true,
	value: jest.fn().mockImplementation((query) => ({
		matches: false,
		media: query,
		onchange: null,
		addListener: jest.fn(), // Deprecated
		removeListener: jest.fn(), // Deprecated
		addEventListener: jest.fn(),
		removeEventListener: jest.fn(),
		dispatchEvent: jest.fn(),
	})),
});

// GX_TEST_ENV=cli takes the JS scan where the prebuilt native module is older than the code.
// `cli` resolves resource paths differently: a few image and drawio expectations fail under it on develop too.
global.VITE_ENVIRONMENT = process.env.GX_TEST_ENV || "test";

if (!process.env.DEBUG_JEST) {
	global.console = {
		...console,
		log: jest.fn(),
		debug: jest.fn(),
		info: jest.fn(),
		warn: jest.fn(),
		error: jest.fn(),
		disabled: true,
	};
}

// OTel spans go to stderr past the console mock above; an app started in an int test would flood the CI job log (4 MB limit).
if (!process.env.DEBUG_JEST) {
	jest.mock("./core/extensions/loggers/opentelemetry/exporters/stderr-json", () => ({
		StderrJsonExporter: class {
			export(_spans, resultCallback) {
				resultCallback({ code: 0 });
			}
			shutdown() {
				return Promise.resolve();
			}
		},
	}));
}

delete process.env.GIT_PROXY_SERVICE_URL;

if (typeof globalThis.ResizeObserver === "undefined") {
	globalThis.ResizeObserver = class {
		observe() {}
		unobserve() {}
		disconnect() {}
	};
}

global.Worker = class {
	postMessage() {}
	terminate() {}
	addEventListener() {}
	removeEventListener() {}
	set onmessage(_fn) {}
	set onerror(_fn) {}
};

jest.setTimeout(15000);

jest.mock("ics-ui-kit/components/textarea", () => ({
	Textarea: "textarea",
	AutogrowTextarea: "textarea",
}));

// Real DialogTitle/DialogDescription need Dialog context and crash in jsdom; `SectionHeader` renders them outside a dialog.
jest.mock("ics-ui-kit/components/dialog", () => ({
	Dialog: "div",
	DialogContent: "div",
	DialogBody: "div",
	DialogTitle: "div",
	DialogDescription: "div",
}));

// https://github.com/jsdom/jsdom/pull/3556
if (!AbortSignal.prototype.throwIfAborted) {
	AbortSignal.prototype.throwIfAborted = function () {
		if (this.aborted) throw this.reason;
	};
}

// jsdom 20 has no AbortSignal.timeout either.
if (!AbortSignal.timeout) {
	AbortSignal.timeout = (ms) => {
		const controller = new AbortController();
		setTimeout(() => controller.abort(new DOMException("The operation timed out.", "TimeoutError")), ms).unref?.();
		return controller.signal;
	};
}

// jsdom has no pointer, yet nwsapi matches `:hover` on every element.
if (typeof Element !== "undefined") {
	const matchesSelector = Element.prototype.matches;
	Element.prototype.matches = function (selectors) {
		return selectors === ":hover" ? false : matchesSelector.call(this, selectors);
	};
}

// The apps initialise it before they create a parser; parses record dependencies with it.
beforeAll(() => jest.requireActual("./core/logic/Hash/Hasher").XxHash.init());
