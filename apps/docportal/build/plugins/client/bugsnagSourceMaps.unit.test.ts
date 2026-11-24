import fs from "fs";
import os from "os";
import path from "path";
import { findSourceMaps, getBundleUrl, isBugsnagUploadEnabled } from "./bugsnagSourceMaps";

describe("isBugsnagUploadEnabled", () => {
	const enabled = { PRODUCTION: "true", UPLOAD_SOURCE_MAPS_TO_BUGSNAG: "true", BUGSNAG_API_KEY: "key" };

	test("is on only when the build is production, asks for the upload and has a key", () => {
		expect(isBugsnagUploadEnabled(enabled)).toBe(true);
		expect(isBugsnagUploadEnabled({ ...enabled, PRODUCTION: "false" })).toBe(false);
		expect(isBugsnagUploadEnabled({ ...enabled, UPLOAD_SOURCE_MAPS_TO_BUGSNAG: "false" })).toBe(false);
		expect(isBugsnagUploadEnabled({ ...enabled, UPLOAD_SOURCE_MAPS_TO_BUGSNAG: undefined })).toBe(false);
		expect(isBugsnagUploadEnabled({ ...enabled, BUGSNAG_API_KEY: "" })).toBe(false);
	});
});

describe("getBundleUrl", () => {
	test("matches the chunk under any host and BASE_PATH", () => {
		expect(getBundleUrl("/assets", "index-ab12.js")).toBe("*/assets/index-ab12.js");
	});
});

describe("findSourceMaps", () => {
	test("pairs each chunk map with its bundle and skips the rest", () => {
		const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bugsnag-maps-"));
		for (const file of ["index-1.js", "index-1.js.map", "tailwind.css", "favicon.ico"]) {
			fs.writeFileSync(path.join(dir, file), "");
		}

		expect(findSourceMaps(dir)).toEqual([{ bundle: "index-1.js", map: "index-1.js.map" }]);
		fs.rmSync(dir, { recursive: true });
	});
});
