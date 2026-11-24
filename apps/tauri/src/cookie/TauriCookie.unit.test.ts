import cryptoJS from "crypto-js";
import TauriCookie from "./TauriCookie";

const VALUE = JSON.stringify({ token: "local-source-token", padding: "x".repeat(300) });

describe("TauriCookie", () => {
	test.each([".", ""])("with a secret still reads a value an older build stored with the public key %j", (key) => {
		TauriCookie.setEncoded(new Map([["source", cryptoJS.AES.encrypt(VALUE, key).toString()]]));
		expect(new TauriCookie("build-secret").get("source")).toBe(VALUE);
	});
});
