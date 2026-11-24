import type { BunPlugin } from "bun";
import fs from "fs";
import path from "path";

const WORKER_URL = /new URL\(\s*["'](\.\/[^"']+\.worker\.ts)["']\s*,\s*import\.meta\.url\s*\)/g;

/** Bundles each worker into `outdir`; the map gives the bundle's file name by the worker's absolute path. */
export const bundleWorkers = async (entries: string[], outdir: string): Promise<Map<string, string>> => {
	const bundles = new Map<string, string>();
	for (const entry of entries) {
		const result = await Bun.build({
			entrypoints: [entry],
			outdir,
			target: "browser",
			format: "esm",
			minify: true,
			naming: "[name]-[hash].[ext]",
		});
		if (!result.success) throw new AggregateError(result.logs, `worker build failed: ${entry}`);
		bundles.set(entry, path.basename(result.outputs[0].path));
	}
	return bundles;
};

/**
 * Bun.build leaves `new URL("./x.worker.ts", import.meta.url)` as is, and the browser asks for a `.ts` file the build
 * never wrote. In the files `filter` matches, the URL is pointed at the worker's bundle from `bundleWorkers`, which
 * lies next to the chunks. A Bun.build run from inside a plugin of another one hangs, so the workers are built before.
 */
export function bundledWorkerPlugin(filter: RegExp, bundles: Map<string, string>): BunPlugin {
	return {
		name: "bundled-worker",
		setup(build) {
			build.onLoad({ filter }, async ({ path: file }) => {
				const source = await fs.promises.readFile(file, "utf8");
				const contents = source.replace(WORKER_URL, (_, worker: string) => {
					const bundle = bundles.get(path.resolve(path.dirname(file), worker));
					if (!bundle) throw new Error(`${worker} in ${file} is not bundled`);
					return `new URL(${JSON.stringify(`./${bundle}`)}, import.meta.url)`;
				});
				return { contents, loader: "ts" };
			});
		},
	};
}
