import { createReadStream, createWriteStream } from "node:fs";
import { readdir, rm, stat } from "node:fs/promises";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import { constants, createBrotliCompress } from "node:zlib";

// Writes `<file>.br` next to every compressible file of a finished web build; `spa` serves them instead.
// A separate step and not a vite plugin: inside vite it ran beside the bundle still held in memory and took
// the build past its heap limit.

const COMPRESSIBLE = /\.(js|mjs|css|html|wasm|json|svg|txt|xml)$/;
const MIN_SIZE = 1024;
const CONCURRENCY = 4;

const precompress = async (file: string) => {
	const { size } = await stat(file);
	if (size < MIN_SIZE) return;

	const target = `${file}.br`;
	const compress = createBrotliCompress({
		params: {
			[constants.BROTLI_PARAM_QUALITY]: constants.BROTLI_MAX_QUALITY,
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

const files = await readdir(dir, { recursive: true });
const compressible = files.filter((file) => COMPRESSIBLE.test(file)).map((file) => path.join(dir, file));
await forEachLimited(compressible, CONCURRENCY, precompress);
