/**
 * @jest-environment jsdom
 */

import { TextDecoder, TextEncoder } from "node:util";

Object.assign(globalThis, { TextDecoder, TextEncoder });

const load = () => {
	jest.resetModules();
	return (require("./sessionId") as typeof import("./sessionId")).getDiagnosticsSessionId;
};

const setItem = Storage.prototype.setItem;
const getItem = Storage.prototype.getItem;

describe("diagnostics session id", () => {
	beforeEach(() => {
		localStorage.clear();
		Object.defineProperty(globalThis, "crypto", {
			configurable: true,
			value: require("node:crypto").webcrypto,
		});
	});

	afterEach(() => {
		Storage.prototype.setItem = setItem;
		Storage.prototype.getItem = getItem;
	});

	test("is eight Crockford base32 characters", () => {
		expect(load()()).toMatch(/^[0-9abcdefghjkmnpqrstvwxyz]{8}$/);
	});

	test("survives a reload", () => {
		const id = load()();

		expect(load()()).toBe(id);
	});

	test("differs between devices", () => {
		const first = load()();
		localStorage.clear();

		expect(load()()).not.toBe(first);
	});

	test("stays the same within a run when storage is unavailable", () => {
		const unavailable = () => {
			throw new Error("private mode");
		};
		Storage.prototype.getItem = unavailable;
		Storage.prototype.setItem = unavailable;
		const get = load();

		expect(get()).toBe(get());
	});
});
