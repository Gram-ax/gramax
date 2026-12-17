import path from "path";
import { fileURLToPath } from "url";
import compileTimeEnv from "../../../scripts/compileTimeEnv.mjs";
import isProduction from "../../../scripts/isProduction.mjs";
import replaceImportPlugin from "./plugins/replaceImportPlugin";
import { copyRuntimeFiles } from "./plugins/server/copyRuntimeFiles";
import { msgpackrExtractPlugin } from "./plugins/server/msgpackrExtractPlugin";
import { reactSSRLayoutEffectPlugin } from "./plugins/server/reactSSRLayoutEffectPlugin";

const dirname = path.dirname(fileURLToPath(import.meta.url));

compileTimeEnv.setVersion("docportal");
compileTimeEnv.setBuildVersion("docportal");

// Bun.build sets NODE_ENV to "development" unless told otherwise, and bakes the branch it picks into the bundle: an
// environment variable of the running server changes nothing.
const productionDefine = isProduction() ? { "process.env.NODE_ENV": JSON.stringify("production") } : {};

const options = {
	outdir: "dist",
	target: "node",
	sourcemap: isProduction() ? "none" : "inline",
	define: {
		...productionDefine,
		"process.env.VITE_ENVIRONMENT": JSON.stringify("docportal"),
		// Read by env() ahead of the runtime environment, the way the vite builds bake them in.
		"process.builtIn": JSON.stringify({
			GRAMAX_VERSION: process.env.GRAMAX_VERSION,
			BUILD_VERSION: process.env.BUILD_VERSION,
			...(process.env.ISSUE_TRACKER_URL ? { ISSUE_TRACKER_URL: process.env.ISSUE_TRACKER_URL } : {}),
		}),
	},
	plugins: [replaceImportPlugin(dirname), reactSSRLayoutEffectPlugin(), msgpackrExtractPlugin()],
} satisfies Omit<Bun.BuildConfig, "entrypoints">;

for (const config of [
	{ entrypoints: ["server/index.ts", "server/search/modulith/modulithSearch.bun.worker.ts"] },
	{
		entrypoints: ["server/search/modulith/resourceParse.bun.worker.ts"],
		root: "server",
		splitting: true,
		naming: { chunk: "search/modulith/resource-parse-chunks/[name]-[hash].[ext]" },
	},
]) {
	const result = await Bun.build({ ...options, ...config });
	if (!result.success) {
		for (const log of result.logs) console.error(log);
		process.exit(1);
	}
}

copyRuntimeFiles(path.resolve(dirname, ".."));
