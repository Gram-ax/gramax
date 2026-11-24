import path from "path";
import { fileURLToPath } from "url";
import compileTimeEnv from "../../../scripts/compileTimeEnv.mjs";
import isProduction from "../../../scripts/isProduction.mjs";
import replaceImportPlugin from "./plugins/replaceImportPlugin";
import { reactSSRLayoutEffectPlugin } from "./plugins/server/reactSSRLayoutEffectPlugin";

const dirname = path.dirname(fileURLToPath(import.meta.url));

compileTimeEnv.setVersion("docportal");
compileTimeEnv.setBuildVersion("docportal");

Bun.build({
	entrypoints: [
		"server/index.ts",
		"server/search/modulith/modulithSearch.bun.worker.ts",
		"server/search/modulith/resourceParse.bun.worker.ts",
	],
	outdir: "dist",
	target: "node",
	sourcemap: isProduction() ? "none" : "inline",
	define: {
		"process.env.VITE_ENVIRONMENT": JSON.stringify("docportal"),
		// Read by env() ahead of the runtime environment, the way the vite builds bake them in.
		"process.builtIn": JSON.stringify({
			GRAMAX_VERSION: process.env.GRAMAX_VERSION,
			BUILD_VERSION: process.env.BUILD_VERSION,
		}),
	},
	plugins: [replaceImportPlugin(dirname), reactSSRLayoutEffectPlugin()],
});
