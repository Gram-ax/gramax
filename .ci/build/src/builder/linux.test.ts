import { describe, expect, test } from "bun:test";
import { LinuxBuilder } from "./linux";

const options = {
	productName: "Gramax",
	productId: "gramax.app",
	useDevelopmentProfile: false,
	version: "",
	updateChannel: "prod",
	useSign: false,
	useSignVerify: false,
};

describe("linux bundle version", () => {
	test("has no pre-release hyphen, which rpm refuses, and stays semver", () => {
		const { version } = new LinuxBuilder({ ...options }).opts;

		expect(version).toMatch(/^\d{4}\.\d{1,2}\.\d{1,2}\+linux\.\d+$/);
		expect(version).not.toContain("-");
	});
});
