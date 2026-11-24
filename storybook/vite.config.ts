import { resolve } from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig, type UserConfig } from "vite";
import { nodePolyfills } from "vite-plugin-node-polyfills";
import appConfig from "../vite.config";

const repoRoot = resolve(__dirname, "..");

// Here, not in `main.ts`: Storybook loads `main.ts` as plain Node ESM, which cannot import the TS app config.
// Only module resolution and compilation are inherited; the SPA settings would fight Storybook's builder.
export default defineConfig(() => {
	const app = appConfig("storybook");

	return {
		resolve: { alias: { ...app.resolve?.alias, "@sb": resolve(repoRoot, "storybook/support") } },
		define: app.define,
		esbuild: app.esbuild,
		envPrefix: app.envPrefix,
		// Markdown renderers spawn ES-module workers, which rollup cannot bundle as `iife`.
		worker: app.worker,
		// The root config omits `react()`; without it JSX falls back to the classic runtime.
		plugins: [react(), nodePolyfills({ protocolImports: true, exclude: ["buffer", "module", "fs"] })],
		// No `server`: the dev builder replaces the whole key, so `fs.allow` lives in `main.ts` `viteFinal`.
	} satisfies UserConfig;
});
