import fs from "fs";
import path from "path";

// `sharp-<platform>-<arch>` is the glibc build; the musl one is `sharp-linuxmusl-<arch>` and does not match.
export const pickSharpPackages = (entries: string[], platform: string, arch: string) =>
	entries.filter((name) => name === `sharp-${platform}-${arch}` || name === `sharp-libvips-${platform}-${arch}`);

// `canvas` is the loader, `canvas-<platform>-<arch>[-gnu]` the native binary (the musl one carries `-musl`).
export const pickCanvasPackages = (entries: string[], platform: string, arch: string) =>
	entries.filter(
		(name) =>
			name === "canvas" || name === `canvas-${platform}-${arch}` || name === `canvas-${platform}-${arch}-gnu`,
	);

// The loader package and its platform binary (`msgpackr-extract-<platform>-<arch>`, no libc in the name).
export const pickMsgpackrPackages = (entries: string[], platform: string, arch: string) =>
	entries.filter((name) => name === `msgpackr-extract-${platform}-${arch}`);

const copy = (from: string, to: string) => {
	fs.mkdirSync(path.dirname(to), { recursive: true });
	fs.cpSync(from, to, { recursive: true });
};

/**
 * Puts next to the server bundle everything it opens at run time but cannot bundle, so that `dist` plus
 * `package.json` is the whole deployable portal: the Docker image and the e2e both run it with nothing else around.
 * What the server needs and does not find here fails on first use, not at the build: add it to this list.
 */
export const copyRuntimeFiles = (appDir: string) => {
	const dist = path.join(appDir, "dist");

	// Loaded by path (`app/resolveModule/rustcall/docportal.ts`); the bundler's own copy of the file is not the one it uses.
	copy(path.join(appDir, "crates/gramax-core-native/gramax-core.node"), path.join(dist, "gramax-core.node"));

	// Resolved by name (`server/search/modulith/pdfWorker.ts`).
	copy(Bun.resolveSync("pdfjs-dist/legacy/build/pdf.worker.mjs", appDir), path.join(dist, "pdf.worker.mjs"));

	// The bundled `sharp` loads its native binary and libvips from node_modules; the nearest one to `dist/index.js` wins.
	const scope = path.join(path.dirname(path.dirname(Bun.resolveSync("sharp/package.json", appDir))), "@img");
	const packages = pickSharpPackages(fs.readdirSync(scope), process.platform, process.arch);
	if (packages.length !== 2) {
		throw new Error(
			`Expected sharp and libvips for ${process.platform}-${process.arch} in ${scope}, found: ${packages}`,
		);
	}
	for (const name of packages) copy(path.join(scope, name), path.join(dist, "node_modules/@img", name));

	// pdf.js loads it to parse a pdf in the search worker; without it the worker crashes and pdfs drop out of search quietly.
	const napiScopeDir = path.dirname(path.dirname(Bun.resolveSync("@napi-rs/canvas/package.json", appDir)));
	const canvas = pickCanvasPackages(fs.readdirSync(napiScopeDir), process.platform, process.arch);
	if (canvas.length !== 2) {
		throw new Error(
			`Expected @napi-rs/canvas for ${process.platform}-${process.arch} in ${napiScopeDir}, found: ${canvas}`,
		);
	}
	for (const name of canvas) copy(path.join(napiScopeDir, name), path.join(dist, "node_modules/@napi-rs", name));

	// `msgpackr` (the search index) uses it when found and otherwise decodes in JS, slower and without an error;
	// `msgpackrExtractPlugin` points the bundled loader at this copy.
	const msgpackrDir = path.dirname(Bun.resolveSync("msgpackr-extract/package.json", appDir));
	copy(msgpackrDir, path.join(dist, "node_modules/msgpackr-extract"));
	const msgpackrScope = path.join(path.dirname(msgpackrDir), "@msgpackr-extract");
	const msgpackr = pickMsgpackrPackages(fs.readdirSync(msgpackrScope), process.platform, process.arch);
	if (msgpackr.length !== 1) {
		throw new Error(
			`Expected msgpackr-extract for ${process.platform}-${process.arch} in ${msgpackrScope}, found: ${msgpackr}`,
		);
	}
	copy(path.join(msgpackrScope, msgpackr[0]), path.join(dist, "node_modules/@msgpackr-extract", msgpackr[0]));
};
