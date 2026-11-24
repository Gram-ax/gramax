import type { BuildConfig } from "bun";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import compileTimeEnv from "../../../scripts/compileTimeEnv.mjs";
import isProduction from "../../../scripts/isProduction.mjs";
import { browserAssertPlugin } from "./plugins/client/browserAssertPlugin";
import { isBugsnagUploadEnabled, uploadSourceMapsToBugsnag } from "./plugins/client/bugsnagSourceMaps";
import { bundledWorkerPlugin, bundleWorkers } from "./plugins/client/bundledWorkerPlugin";
import { copyFaviconPlugin } from "./plugins/client/copyFaviconPlugin";
import { externalizeFontsPlugin } from "./plugins/client/externalizeFonts";
import { fixBrokenChunkExports } from "./plugins/client/fixBrokenChunkExports";
import { lucideNoTreeShakePlugin } from "./plugins/client/lucideNoTreeShakePlugin";
import { otelBrowserEntryPlugin } from "./plugins/client/otelBrowserEntryPlugin";
import { processStubPlugin } from "./plugins/client/processStubPlugin";
import replaceImportPlugin from "./plugins/replaceImportPlugin";

export const dirname = path.dirname(fileURLToPath(import.meta.url));

type BuildOptions = BuildConfig & {
	metafile: string;
};

// Bugsnag groups events by the build version the server bakes in (`build/server.ts` sets the same one),
// and finds the source maps by it.
compileTimeEnv.setBuildVersion("docportal");
const uploadSourceMaps = isBugsnagUploadEnabled();

// React and other libraries drop their development code only when NODE_ENV says production.
const productionEnv = isProduction() ? { NODE_ENV: "production" } : {};
const productionDefine = isProduction() ? { "process.env.NODE_ENV": JSON.stringify("production") } : {};

// HOTFIX STOPGAP (release/2026.11): only the Excel preview worker is bundled, by its path. develop bundles every
// `new URL("./*.worker.ts", import.meta.url)` of the client; on merging the release into develop, keep that version.
const workerBundles = await bundleWorkers(
	[
		path.resolve(
			dirname,
			"../../../core/extensions/markdown/elements/file/edit/components/Preview/Views/ExcelRenderer/excelParse.worker.ts",
		),
	],
	path.resolve(process.cwd(), "dist/assets"),
);

const result = await Bun.build({
	metafile: "../meta.json",
	entrypoints: ["client/index.tsx", "client/Admin.tsx"],
	outdir: "dist/assets",
	target: "browser",
	format: "esm",
	splitting: true,
	minify: true,
	publicPath: "./",
	// Maps for Bugsnag are written beside the chunks, uploaded below and deleted: the image never serves them.
	sourcemap: uploadSourceMaps ? "external" : isProduction() ? "none" : "inline",
	naming: {
		chunk: "[name]-[hash].[ext]",
		asset: "[name]-[hash].[ext]",
	},
	define: {
		global: "window",
		...productionDefine,
		process: JSON.stringify({
			version: [],
			builtIn: [],
			env: { NODE_DEBUG: false, VITE_ENVIRONMENT: "docportal", ...productionEnv },
		}),
	},
	plugins: [
		replaceImportPlugin(dirname),
		otelBrowserEntryPlugin(dirname),
		lucideNoTreeShakePlugin(dirname),
		processStubPlugin(),
		browserAssertPlugin(),
		copyFaviconPlugin(dirname),
		externalizeFontsPlugin({ development: !isProduction() }),
		bundledWorkerPlugin(/\/ExcelRenderer\/createExcelWorker\.ts$/, workerBundles),
	],
} as BuildOptions);

if (!result.success) {
	for (const log of result.logs) console.error(log);
	process.exit(1);
}

fixBrokenChunkExports(path.resolve(process.cwd(), "dist/assets"));

if (uploadSourceMaps) {
	await uploadSourceMapsToBugsnag({
		apiKey: process.env.BUGSNAG_API_KEY as string,
		appVersion: process.env.BUILD_VERSION as string,
		assetsDir: path.resolve(process.cwd(), "dist/assets"),
		endpoint: process.env.BUGSNAG_SOURCE_MAPS_ENDPOINT,
	});
}

const root = path.resolve(dirname, "../../..");

// `EsModuleShimsLoader` fetches the plugin SDK and es-module-shims from `/plugins`; `build-sdk` writes them here.
const pluginRuntimeDir = path.join(root, "core/public/plugins");
if (!fs.existsSync(path.join(pluginRuntimeDir, "sdk.js"))) {
	console.error(`${pluginRuntimeDir}/sdk.js is missing: run \`bun run build-sdk\` first`);
	process.exit(1);
}
fs.cpSync(pluginRuntimeDir, path.resolve(dirname, "../dist/plugins"), { recursive: true });

const { default: postcss } = await import("tailwindcss/node_modules/postcss/lib/postcss.js");
const { default: tailwindcss } = await import("tailwindcss");
const { default: autoprefixer } = await import("autoprefixer");
const { default: tailwindConfig } = await import(path.join(root, "tailwind.config.js"));

const uiKitCss = path.join(root, "core/ui-kit/index.css");
const themeCss = await Bun.file(path.join(root, "node_modules/ics-ui-kit/dist/theme.css")).text();
const cssInput = `${themeCss}\n${await Bun.file(uiKitCss).text()}`;
// biome-ignore lint/suspicious/noExplicitAny: postcss version conflict between tailwindcss bundled and root
const postcssResult = await (postcss as any)([tailwindcss(tailwindConfig), autoprefixer]).process(cssInput, {
	from: uiKitCss,
	to: path.resolve(dirname, "../dist/assets/tailwind.css"),
});

await Bun.write(path.resolve(dirname, "../dist/assets/tailwind.css"), postcssResult.css);
