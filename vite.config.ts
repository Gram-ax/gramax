import fs from "fs";
import { networkInterfaces } from "os";
import * as path from "path";
import { fileURLToPath } from "url";
import { type Plugin, searchForWorkspaceRoot, type UserConfig } from "vite";
import { createHtmlPlugin } from "vite-plugin-html";
import { nodePolyfills as polyfills } from "vite-plugin-node-polyfills";
import env from "./scripts/compileTimeEnv.mjs";
import isProductionFunc from "./scripts/isProduction.mjs";
import { asyncContextPlugin } from "./scripts/plugins/asyncContextPlugin";
import ViteSourceMapUploader from "./scripts/sourceMaps/ViteSourceMapUploader.mjs";
import { desktopHandoffScript } from "./scripts/web/desktopHandoff";

const { getBuiltInVariables, dynamicModules } = env;
if (!process.env.VITE_ENVIRONMENT) process.env.VITE_ENVIRONMENT = "docportal";

const isProduction = isProductionFunc();

const ipv4 = networkInterfaces()?.en0?.[1]?.address ?? "localhost";

const BUILD_ID = Date.now();

/**
 * In git worktrees `node_modules` is a symlink to the main checkout, and the dev server 403s outside `fs.allow`.
 * Also checks the config dir: the config is loaded from `apps/web`, which has no `node_modules`.
 */
const resolvedNodeModules = (): string[] => {
	const roots = [process.cwd(), path.dirname(fileURLToPath(import.meta.url))];

	return [...new Set(roots)].flatMap((root) => {
		const link = path.join(root, "node_modules");
		try {
			const real = fs.realpathSync(link);
			return real === link ? [] : [real];
		} catch {
			return [];
		}
	});
};

// https://github.com/vitejs/vite/issues/15012
const muteWarningsPlugin = (warningsToIgnore: string[][]): Plugin => {
	return {
		name: "mute-warnings",
		enforce: "pre",
		config: (userConfig) => ({
			build: {
				rollupOptions: {
					onwarn(warning, defaultHandler) {
						if (warning.code) {
							const muted = warningsToIgnore.find(
								([code, message]) => code === warning.code && warning.message.includes(message),
							);
							if (muted) return;
						}

						if (userConfig.build?.rollupOptions?.onwarn) {
							userConfig.build.rollupOptions.onwarn(warning, defaultHandler);
						} else {
							defaultHandler(warning);
						}
					},
				},
			},
		}),
	};
};

const htmlInjectData = () => ({
	criticalStyle: `<style>${readFileAsString("core/styles/base.css")}</style>`,
	vars: `<style>${readFileAsString("core/styles/vars.css")}</style>`,
	themes: `<style>${readFileAsString("core/styles/themes.css")}</style>`,
	bodyDatasetInjector: `<script>${readFileAsString("scripts/web/bodyDatasetInjector.js")}</script>`,
	polyfill: `<script>${readFileAsString("scripts/web/polyfill.js")}</script>`,
	tryOpenInDesktop: desktopHandoffScript(process.env, readFileAsString),
	ensureCustomStyleLast: `<script>${readFileAsString("scripts/static/ensureCustomStyleLast.js")}</script>`,
	htmlBuildId: BUILD_ID,
});

// Several pages switch vite-plugin-html into MPA mode, where only pages listed in `pages` get the inject data.
const htmlPluginOptions = (htmlPages: string[]): Parameters<typeof createHtmlPlugin>[0] => {
	const data = htmlInjectData();
	if (htmlPages.length === 1) return { inject: { data }, minify: false, entry: "" };

	return {
		minify: false,
		pages: htmlPages.map((template) => ({ filename: template, template, injectOptions: { data } })),
	};
};

export const appCacheDir = (app: string) => path.resolve(__dirname, ".cache/vite", app);

export default (app: string, htmlPages: string[] = ["index.html"]): UserConfig => ({
	cacheDir: appCacheDir(app),
	logLevel: "info",
	appType: "spa",

	esbuild: {
		keepNames: true,
	},

	plugins: [
		muteWarningsPlugin([
			["MODULE_LEVEL_DIRECTIVE", `"use-client"`],
			["EVAL", "Use of eval"],
		]),
		polyfills({
			protocolImports: true,
			exclude: ["buffer", "module", "fs"],
		}),
		isProduction && process.env.BUGSNAG_API_KEY && process.env.BUILD_VERSION && ViteSourceMapUploader(),
		createHtmlPlugin(htmlPluginOptions(htmlPages)),
		asyncContextPlugin(),
	],

	clearScreen: false,

	resolve: {
		alias: {
			...dynamicModules(),
			"@ui-kit/hooks": path.resolve(__dirname, "core/ui-kit/hooks"),
			"@components": path.resolve(__dirname, "core/components"),
			"@ui-kit": path.resolve(__dirname, "core/ui-kit/components"),
			"@core": path.resolve(__dirname, "core/logic"),
			"@plugins": path.resolve(__dirname, "core/plugins"),
			"@core-ui": path.resolve(__dirname, "core/ui-logic"),
			"@dynamicImports": path.resolve(__dirname, "core/dynamicImports"),
			"@ext": path.resolve(__dirname, "core/extensions"),
			"@app": path.resolve(__dirname, "app"),
		},
	},

	server: {
		sourcemapIgnoreList: (path) => path.includes("node_modules"),
		open: false,
		host: "0.0.0.0",
		port: Number(process.env.PORT) || 5173,
		strictPort: true,
		hmr: {
			protocol: "ws",
			host: ipv4,
			port: 5174,
		},
		fs: {
			allow: [path.join(searchForWorkspaceRoot(process.cwd(), "../../")), ...resolvedNodeModules()],
		},
	},

	define: {
		"process.version": [], // https://github.com/webify/webify-sign/issues/85
		"process.builtIn": getBuiltInVariables(),
		"process.env.NODE_DEBUG": false,
		"process.env.VITE_ENVIRONMENT": JSON.stringify(process.env.VITE_ENVIRONMENT),
		// biome-ignore lint/style/useNamingConvention: ok
		__BUILD_ID__: BUILD_ID,
	},
	publicDir: "./core/public",
	envPrefix: ["VITE_"],

	worker: {
		format: "es",
	},

	build: {
		// ES2023 is what WebKit 16.4 runs: the WKWebView of macOS 13.3, the desktop app's minimumSystemVersion.
		// Below esnext Vite adds an esbuild pass over every chunk (+0.5 GB heap), which only the minified build runs anyway
		target: isProduction ? "es2023" : "esnext",
		// Tailwind 4's own browser floor. Prefixes CSS outside Tailwind (`-webkit-user-select` for WebKit): autoprefixer is gone.
		cssTarget: ["safari16.4", "chrome111", "firefox128"],
		emptyOutDir: true,
		modulePreload: true,
		chunkSizeWarningLimit: 5000,
		outDir: "dist",
		rollupOptions: {
			external: ["fsevents", "services"],
		},
		minify: isProduction,
		sourcemap: isProduction,
	},
});

function readFileAsString(filePath: string) {
	return fs.readFileSync(path.resolve(__dirname, filePath), "utf-8");
}
