import { existsSync, readdirSync, rmSync, statSync } from "fs";
import { join, resolve } from "path";
import { defineConfig, mergeConfig, type Plugin, type UserConfig } from "vite";
import { viteStaticCopy } from "vite-plugin-static-copy";
import env from "../../scripts/compileTimeEnv.mjs";
import getOutputFileNames from "../../scripts/getOutputFileNames.js";
import { appCacheDir } from "../../vite.config";
import { createWebConfig } from "../web/vite.config.js";

const { setVersion, setBuildVersion, dynamicModules } = env;

// The CLI has the app's page only: the other pages of the web build (the GES cloud "not found" one) are not its own.
const browserConfig = createWebConfig(["index.html"]);

setVersion("static");
setBuildVersion("static");

const getAssetPath = (): string => {
	const isProduction = process.env.PRODUCTION === "true";
	const gramaxVersion = process.env.GRAMAX_NPM_VERSION || process.env.ASSETS_VERSION;

	if (isProduction && !gramaxVersion) throw new Error("GRAMAX_NPM_VERSION must be specified in production build");

	const date = new Date().toISOString().split("T")[0].replace(/-/g, "");
	return `${process.env.ASSETS_VERSION ? "versioned-assets" : "assets"}/${gramaxVersion || `dev_${date}`}`;
};

export default defineConfig(async ({ isSsrBuild }) => {
	process.env.VITE_ENVIRONMENT = isSsrBuild ? "cli" : "static";
	// The whole build, not only React's choice: JSX compiled in another mode (`NODE_ENV=test` of the tests) calls
	// `jsxDEV`, which the production React does not have.
	if (isSsrBuild) process.env.NODE_ENV = "production";

	// eslint-disable-next-line @typescript-eslint/no-floating-promises
	browserConfig.plugins = browserConfig.plugins.filter((plugin) => (plugin as Plugin)?.name !== "create-zip-assets");

	if (isSsrBuild) {
		delete browserConfig.build.rollupOptions;
		delete browserConfig.resolve.alias["fs-extra"];
		// eslint-disable-next-line @typescript-eslint/no-floating-promises
		browserConfig.plugins = browserConfig.plugins.filter(
			(plugin) => (plugin as Plugin)?.name !== "vite-plugin-node-polyfills",
		);
	}

	const assetsDir = isSsrBuild ? undefined : getAssetPath();

	return mergeConfig(browserConfig, {
		cacheDir: appCacheDir("cli"),
		resolve: {
			alias: {
				...dynamicModules(),
				"lucide-animated-icons/dynamic": resolve(__dirname, "./staticAnimatedIconLoaders.ts"),
			},
		},
		base: "",
		ssr: {
			noExternal: /^(?!shelljs$|graceful-fs$)/,
		},
		...(isSsrBuild ? { publicDir: "./public" } : { publicDir: false }),
		build: {
			// the Node CLI is not bound to the desktop WebKit level, and below esnext esbuild drops `with: { type: "json" }`
			// the browser bundle is shipped inside static sites on every branch (including static-builder images built without PRODUCTION=true), so always minify it
			...(isSsrBuild ? { target: "esnext" } : { target: "es2023", minify: true }),
			emptyOutDir: !isSsrBuild,
			rollupOptions: {
				external: ["./package.json", "sharp", "canvas"],
				output: {
					importAttributesKey: "with",
					...(assetsDir ? getOutputFileNames(assetsDir) : {}),
				},
			},
			sourcemap: false,
			reportCompressedSize: false,
			assetsDir,
		},
		plugins: [
			...(isSsrBuild
				? [
						{
							name: "clean-dist-except",
							buildStart() {
								const distPath = resolve(__dirname, "./dist");
								const protectedFolderName = "./bundle";
								const protectedFolderPath = resolve(distPath, protectedFolderName);

								try {
									if (!existsSync(distPath)) return;
									const filesAndFolders = readdirSync(distPath);
									filesAndFolders.forEach((item) => {
										const itemPath = join(distPath, item);
										if (itemPath !== protectedFolderPath) {
											const stats = statSync(itemPath);
											if (stats.isDirectory()) {
												rmSync(itemPath, { recursive: true, force: true });
											} else {
												rmSync(itemPath, { force: true });
											}
										}
									});
								} catch (err) {
									console.error(`Failed to clear dist folder: ${err.message}`);
								}
							},
						},
						viteStaticCopy({
							targets: [
								{
									src: "./src/package.json",
									dest: "./",
								},
							],
						}),
					]
				: [
						viteStaticCopy({
							targets: [
								{
									src: "../../core/public/favicon.ico",
									dest: "./",
								},
							],
						}),
					]),
		],
		define: {
			"process.builtIn": { READ_ONLY: "true", SERVER_APP: "true" },
			"process.env.VITE_ENVIRONMENT": JSON.stringify(process.env.VITE_ENVIRONMENT),
			// Vite leaves it alone in a server build, and the development React would be picked on the user's machine.
			...(isSsrBuild ? { "process.env.NODE_ENV": JSON.stringify("production") } : {}),
		},
	} as UserConfig);
});
