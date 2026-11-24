import type { BuildConfig } from "bun";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import isProduction from "../../../scripts/isProduction.mjs";
import { browserAssertPlugin } from "./plugins/client/browserAssertPlugin";
import { copyFaviconPlugin } from "./plugins/client/copyFaviconPlugin";
import { fixBrokenChunkExports } from "./plugins/client/fixBrokenChunkExports";
import { lucideNoTreeShakePlugin } from "./plugins/client/lucideNoTreeShakePlugin";
import { otelBrowserEntryPlugin } from "./plugins/client/otelBrowserEntryPlugin";
import { processStubPlugin } from "./plugins/client/processStubPlugin";
import replaceImportPlugin from "./plugins/replaceImportPlugin";

export const dirname = path.dirname(fileURLToPath(import.meta.url));

type BuildOptions = BuildConfig & {
	metafile: string;
};

// React and other libraries drop their development code only when NODE_ENV says production.
const productionEnv = isProduction() ? { NODE_ENV: "production" } : {};
const productionDefine = isProduction() ? { "process.env.NODE_ENV": JSON.stringify("production") } : {};

const result = await Bun.build({
	metafile: "../meta.json",
	entrypoints: ["client/index.tsx", "client/Admin.tsx"],
	outdir: "dist/assets",
	target: "browser",
	format: "esm",
	splitting: true,
	minify: true,
	publicPath: "./",
	sourcemap: isProduction() ? "none" : "inline",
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
	],
} as BuildOptions);

if (!result.success) {
	for (const log of result.logs) console.error(log);
	process.exit(1);
}

fixBrokenChunkExports(path.resolve(process.cwd(), "dist/assets"));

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
