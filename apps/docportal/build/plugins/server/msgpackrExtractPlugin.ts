import type { BunPlugin } from "bun";

// Where `copyRuntimeFiles` puts the package: the loader reads its `package.json` and resolves the platform binary
// package (`@msgpackr-extract/msgpackr-extract-<platform>-<arch>`) from there.
const LOADER_DIR = `require("path").join(process.cwd(), "dist/node_modules/msgpackr-extract")`;

/**
 * `msgpackr-extract/index.js` hands its own `__dirname` to the native-module loader, and the bundler writes that in as
 * the absolute path of the build machine (`/app/node_modules/msgpackr-extract` in the image). A `dist` copied anywhere
 * else does not have that folder, `msgpackr` falls back to its JS decoder without a word, and the search index is read
 * slower. The loader is pointed at the copy next to the bundle instead.
 */
export const redirectLoaderDir = (code: string) => {
	if (!code.includes("__dirname")) {
		throw new Error("msgpackr-extract/index.js no longer uses __dirname: update msgpackrExtractPlugin");
	}
	return code.replaceAll("__dirname", LOADER_DIR);
};

export function msgpackrExtractPlugin(): BunPlugin {
	return {
		name: "msgpackr-extract-loader-dir",
		setup(build) {
			build.onLoad({ filter: /[\\/]msgpackr-extract[\\/]index\.js$/ }, async (args) => ({
				contents: redirectLoaderDir(await Bun.file(args.path).text()),
				loader: "js",
			}));
		},
	};
}
