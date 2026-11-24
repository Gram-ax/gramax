import { createReadStream, createWriteStream } from "node:fs";
import { readdir, rm, stat } from "node:fs/promises";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import { constants, createBrotliCompress } from "node:zlib";

// Writes `<file>.br` next to every compressible file of a finished web build; `spa` serves them instead.
// A separate step and not a vite plugin: inside vite it ran beside the bundle still held in memory and took
// the build past its heap limit.
// Runs only when PRECOMPRESS_QUALITY is set: the production image asks for 11, MR stands for 5. Quality 11 spends
// minutes on the main bundle, and a local build served from localhost gains nothing from it.

const QUALITY = process.env.PRECOMPRESS_QUALITY;
const COMPRESSIBLE = /\.(js|mjs|css|html|wasm|json|svg|txt|xml)$/;
const MIN_SIZE = 1024;
const CONCURRENCY = 4;

const precompress = async (file: string) => {
	const { size } = await stat(file);
	if (size < MIN_SIZE) return;

	const target = `${file}.br`;
	const compress = createBrotliCompress({
		params: {
			[constants.BROTLI_PARAM_QUALITY]: Number(QUALITY),
			[constants.BROTLI_PARAM_SIZE_HINT]: size,
		},
	});
	await pipeline(createReadStream(file), compress, createWriteStream(target));

	if ((await stat(target)).size >= size) await rm(target);
};

const forEachLimited = async <T>(items: T[], limit: number, run: (item: T) => Promise<void>) => {
	const queue = [...items];
	const worker = async () => {
		for (let item = queue.shift(); item !== undefined; item = queue.shift()) await run(item);
	};
	await Promise.all(Array.from({ length: limit }, worker));
};

const dir = process.argv[2];
if (!dir) throw new Error("usage: precompress.ts <build dir>");
if (!QUALITY) {
	console.log("precompress: skipped, PRECOMPRESS_QUALITY is not set");
	process.exit(0);
}
if (!/^(\d|1[01])$/.test(QUALITY)) throw new Error(`PRECOMPRESS_QUALITY must be 0-11, got "${QUALITY}"`);

const files = await readdir(dir, { recursive: true });
const compressible = files.filter((file) => COMPRESSIBLE.test(file)).map((file) => path.join(dir, file));
await forEachLimited(compressible, CONCURRENCY, precompress);
