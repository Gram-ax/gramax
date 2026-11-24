import cryptoJS from "crypto-js";
import WebCookie from "./WebCookie";

const VALUE = JSON.stringify({ token: "local-source-token", padding: "x".repeat(300) });

describe("WebCookie", () => {
	beforeEach(() => localStorage.clear());

	test.each([".", ""])("with a secret migrates a value an older build stored with the public key %j", (key) => {
		localStorage.setItem("source", cryptoJS.AES.encrypt(VALUE, key).toString());
		const cookie = new WebCookie("build-secret");

		expect(cookie.get("source")).toBe(VALUE);
		expect(new WebCookie("build-secret").get("source")).toBe(VALUE);
	});
});
