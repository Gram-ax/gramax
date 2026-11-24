import react from "@vitejs/plugin-react";
import { mergeConfig, type UserConfig } from "vite";
import mkcert from "vite-plugin-mkcert";
import env from "../../scripts/compileTimeEnv.mjs";
import getOutputFileNames from "../../scripts/getOutputFileNames";
import baseConfig from "../../vite.config";

const { setVersion, setBuildVersion, dynamicModules } = env;

process.env.VITE_ENVIRONMENT = "web";
const noMkCert = !!process.env.NO_MKCERT;

setVersion("web");
setBuildVersion("web");

/** The web build; the CLI builds its own pages on top of it, and a page it does not have must not be listed. */
export const createWebConfig = (htmlPages: string[]) =>
	mergeConfig(baseConfig("web", htmlPages), {
		plugins: [!noMkCert && mkcert(), react()],
		publicDir: "../../core/public",
		server: {
			hmr: { protocol: "wss", host: "localhost", clientPort: 5173, port: 5173 },
			headers: {
				"Cross-Origin-Opener-Policy": "same-origin",
				"Cross-Origin-Embedder-Policy": "require-corp",
			},
		},
		envDir: "../..",
		build: {
			resolve: {
				alias: dynamicModules(),
			},
			rollupOptions: {
				output: getOutputFileNames(),
			},
		},
	} as UserConfig);

export default createWebConfig(["index.html", "gesCloudNotFound.html"]);
