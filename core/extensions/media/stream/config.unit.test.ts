/** @jest-environment node */
import { readMediaStreamConfig } from "./config";

const hopsOf = (value: string | undefined) =>
	readMediaStreamConfig((name) => (name === "TRUSTED_PROXY_HOPS" ? value : undefined)).trustedProxyHops;

describe("readMediaStreamConfig trustedProxyHops", () => {
	it("trusts the one proxy in front of a media host when the variable is unset", () => {
		expect(hopsOf(undefined)).toBe(1);
	});

	it("takes a set value over the default, zero included", () => {
		expect(hopsOf("2")).toBe(2);
		expect(hopsOf("0")).toBe(0);
	});

	it.each(["one", "-1", "1.5", "1​"])("refuses %p instead of trusting no proxy", (value) => {
		expect(() => hopsOf(value)).toThrow(`TRUSTED_PROXY_HOPS must be an integer of at least 0, got "${value}"`);
	});
});
