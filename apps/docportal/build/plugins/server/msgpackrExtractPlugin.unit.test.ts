import { redirectLoaderDir } from "./msgpackrExtractPlugin";

describe("redirectLoaderDir", () => {
	it("hands the native-module loader the folder next to the bundle instead of the build machine's", () => {
		const code = "module.exports = require('node-gyp-build-optional-packages')(__dirname);";

		const redirected = redirectLoaderDir(code);

		expect(redirected).not.toContain("__dirname");
		expect(redirected).toContain('"dist/node_modules/msgpackr-extract"');
	});

	it("fails the build when the file stops using __dirname, rather than leaving the old path in", () => {
		expect(() => redirectLoaderDir("module.exports = require('./other');")).toThrow("no longer uses __dirname");
	});
});
