import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { BunPlugin } from "bun";
import { generate, ident, parse, walk } from "css-tree";
import { create, type FileSystem } from "enhanced-resolve";

type FontResolver = ReturnType<typeof create.sync>;

const fontExtensions: Record<string, string> = {
	"font/woff2": "woff2",
	"font/woff": "woff",
	"font/ttf": "ttf",
	"font/otf": "otf",
	"application/vnd.ms-fontobject": "eot",
	"application/octet-stream": "ttf",
	"image/svg+xml": "svg",
};

export function externalizeFontsPlugin({ development = false } = {}): BunPlugin {
	return {
		name: "externalize-fonts",
		setup(build) {
			if (!build.config.outdir) throw new Error("externalize-fonts requires an outdir");
			const assetsDir = path.resolve(build.config.outdir);
			const externalFonts = new Set<string>();
			const emittedFonts = new Set<string>();
			const resolveFont = create.sync({
				// Only sync APIs are used; enhanced-resolve's async readdir overloads differ from Node's types.
				fileSystem: fs as unknown as FileSystem,
				preferRelative: true,
				conditionNames: ["browser", "import", "default", ...(development ? ["development"] : [])],
				aliasFields: ["browser"],
				mainFields: ["browser", "module", "main"],
				extensions: [],
			});

			build.onLoad({ filter: /\.css$/, namespace: "file" }, ({ path: cssPath }) => {
				const source = fs.readFileSync(cssPath, "utf8");
				const ast = parse(source, {
					filename: cssPath,
					positions: true,
					parseAtrulePrelude: false,
					parseRulePrelude: false,
				});
				const replacements: { start: number; end: number; value: string }[] = [];
				walk(ast, {
					visit: "Url",
					enter(node) {
						if (
							ident.decode(this.atrule?.name ?? "").toLowerCase() !== "font-face" ||
							ident.decode(this.declaration?.property ?? "").toLowerCase() !== "src"
						)
							return;
						const font = readFont(node.value, cssPath, resolveFont);
						if (!font) return;
						const hash = createHash("sha256").update(font.bytes).digest("hex").slice(0, 16);
						const fontFile = `font-${hash}.${font.extension}`;
						if (!emittedFonts.has(fontFile)) {
							fs.mkdirSync(assetsDir, { recursive: true });
							fs.writeFileSync(path.join(assetsDir, fontFile), font.bytes);
							emittedFonts.add(fontFile);
						}
						const fontUrl = `./${fontFile}${font.suffix}`;
						externalFonts.add(fontUrl);
						node.value = fontUrl;
						replacements.push({
							start: node.loc!.start.offset,
							end: node.loc!.end.offset,
							value: generate(node),
						});
					},
				});
				let contents = source;
				for (const { start, end, value } of replacements.sort((a, b) => b.start - a.start)) {
					contents = contents.slice(0, start) + value + contents.slice(end);
				}
				if (contents === source) return;
				return { contents: contents.replace(/^\uFEFF/, ""), loader: "css" };
			});

			// Bun keeps an external CSS URL as written, so onLoad supplies its final relative path.
			build.onResolve({ filter: /^\.\/font-[a-f0-9]{16}\./, namespace: "file" }, ({ path: fontUrl }) => {
				if (externalFonts.has(fontUrl)) return { path: fontUrl, external: true };
			});
		},
	};
}

function readFont(url: string, cssPath: string, resolveFont: FontResolver) {
	if (url.startsWith("data:")) {
		const data = /^data:([^;,]+);base64,([A-Za-z0-9+/=]+)([?#].*)?$/.exec(url);
		if (!data) return;
		const extension = fontExtensions[data[1]];
		if (!extension) return;
		return { bytes: Buffer.from(data[2], "base64"), extension, suffix: data[3] ?? "" };
	}
	if (/^(?:[a-z][a-z0-9+.-]*:|\/|#)/i.test(url)) return;
	const resource = /^([^?#]+)(.*)$/.exec(url);
	if (!resource) return;
	const [, file, suffix = ""] = resource;
	const extension = path.extname(file).slice(1).toLowerCase();
	if (!/^(?:woff2?|ttf|otf|eot|svg)$/.test(extension)) return;
	const resolved = resolveFontPath(file, path.dirname(cssPath), resolveFont);
	if (!resolved) return;
	const bytes = fs.readFileSync(resolved);
	return { bytes, extension, suffix };
}

function resolveFontPath(file: string, directory: string, resolveFont: FontResolver) {
	try {
		return resolveFont(directory, file);
	} catch (error) {
		if (!(error instanceof Error) || !("details" in error)) throw error;
		let decoded: string;
		try {
			decoded = decodeURIComponent(file);
		} catch (decodeError) {
			if (!(decodeError instanceof URIError)) throw decodeError;
			throw error;
		}
		if (decoded === file) throw error;
		const fallback = path.resolve(directory, decoded);
		if (!fs.existsSync(fallback)) throw error;
		return fallback;
	}
}
