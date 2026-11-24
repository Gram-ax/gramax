import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { findChunksImportingWorkerEntry } from "./workerChunks";

const readAssets = async (dir: string): Promise<Map<string, string>> => {
	const names = (await readdir(dir)).filter((name) => /\.m?js$/.test(name));
	return new Map(
		await Promise.all(names.map(async (name) => [name, await readFile(path.join(dir, name), "utf8")] as const)),
	);
};

const assets = path.join(process.argv[2] ?? "dist", "assets");
const found = findChunksImportingWorkerEntry(await readAssets(assets));
for (const [entry, chunks] of found) console.error(`${entry} is imported back by ${chunks.join(", ")}`);
if (found.size) {
	console.error("A worker's chunks must not import its entry: import that module statically in the worker.");
	process.exit(1);
}
