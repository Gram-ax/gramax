import { browser } from "@bugsnag/source-maps";
import fs from "fs";
import path from "path";

const UPLOAD_CONCURRENCY = 10;

export const isBugsnagUploadEnabled = (env: NodeJS.ProcessEnv = process.env) =>
	env.PRODUCTION === "true" && env.UPLOAD_SOURCE_MAPS_TO_BUGSNAG === "true" && !!env.BUGSNAG_API_KEY;

// The portal can be served from any host and under any BASE_PATH, so the stack frame URL is only known
// by its tail: `<host>[/<BASE_PATH>]/assets/<file>`. Chunk names carry a content hash, so the tail is unique.
export const getBundleUrl = (assetsUrlPath: string, file: string) => `*${assetsUrlPath}/${file}`;

export const findSourceMaps = (assetsDir: string) =>
	fs
		.readdirSync(assetsDir)
		.filter((file) => file.endsWith(".js.map"))
		.map((map) => ({ bundle: map.slice(0, -".map".length), map }));

interface UploadOptions {
	apiKey: string;
	appVersion: string;
	assetsDir: string;
	// Bugsnag On-Premise upload server; the SaaS endpoint when unset.
	endpoint?: string;
}

/**
 * Uploads the source map of every JS chunk in `assetsDir` to Bugsnag, then deletes all `.map` files so the
 * image does not serve the sources. Throws when an upload fails: a release without maps is silently unreadable.
 */
export const uploadSourceMapsToBugsnag = async ({ apiKey, appVersion, assetsDir, endpoint }: UploadOptions) => {
	const sourceMaps = findSourceMaps(assetsDir);
	try {
		console.log(`Uploading ${sourceMaps.length} source maps to Bugsnag (appVersion ${appVersion})`);
		const queue = [...sourceMaps];
		const worker = async () => {
			for (let item = queue.shift(); item; item = queue.shift()) {
				await browser.uploadOne({
					apiKey,
					appVersion,
					endpoint,
					overwrite: true,
					bundleUrl: getBundleUrl("/assets", item.bundle),
					bundle: path.join(assetsDir, item.bundle),
					sourceMap: path.join(assetsDir, item.map),
				});
			}
		};
		await Promise.all(Array.from({ length: UPLOAD_CONCURRENCY }, worker));
	} finally {
		for (const file of fs.readdirSync(assetsDir)) {
			if (file.endsWith(".map")) fs.rmSync(path.join(assetsDir, file));
		}
	}
};
