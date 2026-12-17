import { resolve } from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin, type UserConfig } from "vite";
import { nodePolyfills } from "vite-plugin-node-polyfills";
import appConfig from "../vite.config";

const repoRoot = resolve(__dirname, "..");

const PDF_WORKER = "pdfjs-dist/build/pdf.worker.min.mjs";

/**
 * The portal's frontend modules import the pdf worker through Bun's file loader, for its URL. Vite's twin is `?url`;
 * an alias is not enough, the dependency scan pre-bundles the worker as a module with no default export.
 */
const pdfWorkerUrl: Plugin = {
	name: "pdf-worker-url",
	enforce: "pre",
	resolveId(id, importer) {
		if (id === PDF_WORKER) return this.resolve(`${PDF_WORKER}?url`, importer, { skipSelf: true });
	},
};

// Here, not in `main.ts`: Storybook loads `main.ts` as plain Node ESM, which cannot import the TS app config.
// Only module resolution and compilation are inherited; the SPA settings would fight Storybook's builder.
export default defineConfig(() => {
	const app = appConfig("storybook");

	return {
		resolve: {
			alias: {
				...app.resolve?.alias,
				"@sb": resolve(repoRoot, "storybook/support"),
				"pdfjs-dist/build/pdf.worker.min.mjs": `${resolve(repoRoot, "node_modules/pdfjs-dist/build/pdf.worker.min.mjs")}?url`,
			},
		},
		optimizeDeps: { exclude: ["pdfjs-dist/build/pdf.worker.min.mjs"] },
		define: app.define,
		esbuild: app.esbuild,
		envPrefix: app.envPrefix,
		// Markdown renderers spawn ES-module workers, which rollup cannot bundle as `iife`.
		worker: app.worker,
		// The root config omits `react()`; without it JSX falls back to the classic runtime.
		plugins: [pdfWorkerUrl, react(), nodePolyfills({ protocolImports: true, exclude: ["buffer", "module", "fs"] })],
		// No `server`: the dev builder replaces the whole key, so `fs.allow` lives in `main.ts` `viteFinal`.
	} satisfies UserConfig;
});
