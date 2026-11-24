import { execFileSync } from "child_process";
import { existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from "fs";
import { readFile } from "fs/promises";
import { createServer, type Server } from "http";
import type { AddressInfo } from "net";
import { tmpdir } from "os";
import { join, relative } from "path";
import { deflateSync } from "zlib";

/**
 * A catalog shape to measure.
 *
 * Sizes follow what users report rather than round numbers: the stash epic's customer catalog has
 * 3393 files, and a documentation catalog with screenshots is a few hundred articles carrying a
 * couple of full-HD images each — the bytes a browser decodes, not the bytes on disk, are what an
 * image costs in memory.
 */
export type CatalogProfile = {
	name: string;
	articles: number;
	/** Paragraphs per article; six make an article of about 4 KB, the median of the docs catalog. */
	paragraphs: number;
	imagesPerArticle: number;
	/** Every n-th article links a binary attachment; 0 for none. */
	attachmentEvery: number;
	attachmentBytes: number;
};

const IMAGE_WIDTH = 1920;
const IMAGE_HEIGHT = 1080;
/** Distinct pictures; the rest are copies under other names, so the generator stays fast. */
const IMAGE_VARIANTS = 6;
const FOLDER_SIZE = 100;
const MB = 1024 * 1024;

export const PROFILES: Record<string, CatalogProfile> = {
	s: { name: "s", articles: 100, paragraphs: 6, imagesPerArticle: 0, attachmentEvery: 0, attachmentBytes: 0 },
	m: { name: "m", articles: 1000, paragraphs: 6, imagesPerArticle: 0, attachmentEvery: 0, attachmentBytes: 0 },
	l: { name: "l", articles: 3000, paragraphs: 6, imagesPerArticle: 0, attachmentEvery: 0, attachmentBytes: 0 },
	heavy: {
		name: "heavy",
		articles: 150,
		paragraphs: 6,
		imagesPerArticle: 2,
		attachmentEvery: 15,
		attachmentBytes: 5 * MB,
	},
};

/** Bump when the generated content changes, so a cached catalog of the old shape is not reused. */
const GENERATOR_VERSION = 2;

export const catalogName = (profile: CatalogProfile) => `memory-${profile.name}`;

/** The article every profile has at the same path: navigation and editing start from it. */
export const articlePath = (n: number) => `docs/part-${Math.ceil(n / FOLDER_SIZE)}/a-${n}`;

/** A long article (≈250 KB of markdown) for typing in a big document. */
export const LONG_ARTICLE = "docs/long";

/** A word that occurs in roughly a third of the articles — a search with many hits. */
export const SEARCH_WORD = "lighthouse";

const WORDS = (
	"catalog article section workspace branch commit editor table figure lighthouse paragraph storage index " +
	"render layout version review publish draft heading content reader search diagram release module " +
	"property template snippet comment author history merge request export print settings"
).split(" ");

/** Deterministic, so two runs of one profile seed byte-identical trees. */
const lcg = (seed: number) => {
	let state = seed >>> 0 || 1;
	return () => {
		state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
		return state;
	};
};

const sentence = (next: () => number, words: number) =>
	Array.from({ length: words }, () => WORDS[next() % WORDS.length]).join(" ");

const paragraph = (next: () => number) => {
	const text = sentence(next, 60);
	return `${text[0].toUpperCase()}${text.slice(1)}.`;
};

const table = (next: () => number, rows: number) => {
	const head = "| Name | Value | Note |\n|---|---|---|";
	const body = Array.from({ length: rows }, (_, i) => `| row ${i} | ${next() % 1000} | ${sentence(next, 4)} |`);
	return [head, ...body].join("\n");
};

const article = (profile: CatalogProfile, n: number): string => {
	const next = lcg(n);
	const blocks = [`---\ntitle: Article ${n}\n---`, `Article ${n} of the ${profile.name} memory catalog.`];

	for (let i = 0; i < profile.paragraphs; i++) {
		if (i === 2) blocks.push(`## Section ${n}.${i}`);
		blocks.push(paragraph(next));
	}

	blocks.push(["- first item", "- second item", "- third item"].join("\n"));
	blocks.push(table(next, 4));
	blocks.push("```ts\nconst answer = 42;\nexport default answer;\n```");
	for (let i = 0; i < profile.imagesPerArticle; i++) blocks.push(`![Figure ${i}](./a-${n}-img-${i}.png)`);
	if (profile.attachmentEvery && n % profile.attachmentEvery === 0) blocks.push(`[Attachment](./a-${n}-file.zip)`);
	if (n < profile.articles) blocks.push(`See [the next article](./a-${n + 1}.md).`);

	return `${blocks.join("\n\n")}\n`;
};

const longArticle = (): string => {
	const next = lcg(7);
	const blocks = ["---\ntitle: Long article\n---"];
	for (let i = 0; i < 400; i++) {
		if (i % 20 === 0) blocks.push(`## Chapter ${i / 20}`, table(next, 8));
		blocks.push(paragraph(next));
	}
	return `${blocks.join("\n\n")}\n`;
};

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
	let c = n;
	for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
	return c >>> 0;
});

const crc32 = (buf: Buffer) => {
	let c = 0xffffffff;
	for (const byte of buf) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
	return (c ^ 0xffffffff) >>> 0;
};

const pngChunk = (type: string, data: Buffer) => {
	const length = Buffer.alloc(4);
	length.writeUInt32BE(data.length);
	const typed = Buffer.concat([Buffer.from(type, "ascii"), data]);
	const crc = Buffer.alloc(4);
	crc.writeUInt32BE(crc32(typed));
	return Buffer.concat([length, typed, crc]);
};

/**
 * A full-HD RGB picture: flat 16-pixel tiles with one bit of noise on top, which lands at about a
 * megabyte on disk — what a screenshot weighs — while decoding to the 8 MB every 1920×1080 image costs.
 */
const png = (seed: number): Buffer => {
	const next = lcg(seed);
	const stride = IMAGE_WIDTH * 3 + 1;
	const raw = Buffer.alloc(stride * IMAGE_HEIGHT);
	const tiles = Array.from({ length: 256 }, () => next() & 0xfefefe);

	for (let y = 0; y < IMAGE_HEIGHT; y++) {
		for (let x = 0; x < IMAGE_WIDTH; x++) {
			const tile = tiles[((x >> 4) * 31 + (y >> 4) * 17) & 0xff];
			const noise = next();
			const offset = y * stride + 1 + x * 3;
			raw[offset] = (tile >> 16) | (noise & 1);
			raw[offset + 1] = ((tile >> 8) & 0xff) | ((noise >> 1) & 1);
			raw[offset + 2] = (tile & 0xff) | ((noise >> 2) & 1);
		}
	}

	const header = Buffer.alloc(13);
	header.writeUInt32BE(IMAGE_WIDTH, 0);
	header.writeUInt32BE(IMAGE_HEIGHT, 4);
	header.set([8, 2, 0, 0, 0], 8);

	return Buffer.concat([
		Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
		pngChunk("IHDR", header),
		pngChunk("IDAT", deflateSync(raw, { level: 6 })),
		pngChunk("IEND", Buffer.alloc(0)),
	]);
};

const randomBytes = (seed: number, length: number) => {
	const next = lcg(seed);
	const buf = Buffer.alloc(length);
	for (let i = 0; i < length; i += 4) buf.writeUInt32LE(next(), Math.min(i, length - 4));
	return buf;
};

const git = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, stdio: "pipe" });

const writeTree = (root: string, profile: CatalogProfile) => {
	const write = (path: string, content: string | Buffer) => {
		const full = join(root, path);
		mkdirSync(join(full, ".."), { recursive: true });
		writeFileSync(full, content);
	};

	const images = Array.from({ length: profile.imagesPerArticle ? IMAGE_VARIANTS : 0 }, (_, i) => png(i + 1));

	write(".doc-root.yaml", `title: ${catalogName(profile)}\n`);
	// A folder without `_index.md` is flattened into its parent; a real catalog has sections.
	write("docs/_index.md", "---\ntitle: Docs\n---\n");
	for (let part = 1; part <= Math.ceil(profile.articles / FOLDER_SIZE); part++)
		write(`docs/part-${part}/_index.md`, `---\ntitle: Part ${part}\n---\n`);
	write(`${LONG_ARTICLE}.md`, longArticle());

	for (let n = 1; n <= profile.articles; n++) {
		const folder = articlePath(n).replace(/\/[^/]+$/, "");
		write(`${articlePath(n)}.md`, article(profile, n));
		for (let i = 0; i < profile.imagesPerArticle; i++)
			write(`${folder}/a-${n}-img-${i}.png`, images[(n + i) % images.length]);
		if (profile.attachmentEvery && n % profile.attachmentEvery === 0)
			write(`${folder}/a-${n}-file.zip`, randomBytes(n, profile.attachmentBytes));
	}

	// A catalog users have is a clone: a repository with its history packed, not a bare folder —
	// opening it walks the working copy against the index.
	git(root, "init", "-q", "-b", "master");
	git(root, "-c", "user.name=e2e", "-c", "user.email=e2e@gram.ax", "add", "-A");
	git(root, "-c", "user.name=e2e", "-c", "user.email=e2e@gram.ax", "commit", "-q", "-m", "seed");
	git(root, "repack", "-adq");
	git(root, "prune-packed");
};

const listFiles = (root: string): string[] => {
	const out: string[] = [];
	const walk = (dir: string) => {
		for (const entry of readdirSync(dir)) {
			const full = join(dir, entry);
			if (statSync(full).isDirectory()) walk(full);
			else out.push(relative(root, full).split("\\").join("/"));
		}
	};
	walk(root);
	return out.sort();
};

export type BuiltCatalog = { root: string; files: string[]; bytes: number };

/** Generates the catalog once per profile and generator version; later runs reuse the tree. */
export const buildCatalog = (profile: CatalogProfile): BuiltCatalog => {
	const root = join(tmpdir(), "gx-e2e-memory", `v${GENERATOR_VERSION}`, catalogName(profile));
	const done = join(root, "..", `${catalogName(profile)}.done`);

	if (!existsSync(done)) {
		rmSync(root, { recursive: true, force: true });
		mkdirSync(root, { recursive: true });
		writeTree(root, profile);
		writeFileSync(done, "");
	}

	const files = listFiles(root);
	const bytes = files.reduce((sum, file) => sum + statSync(join(root, file)).size, 0);
	return { root, files, bytes };
};

/**
 * Serves a generated tree to the page, which writes it into its own OPFS.
 *
 * A file at a time over HTTP rather than one archive through `page.evaluate`: the heavy profile is
 * hundreds of megabytes, and pushing that through the CDP pipe as JSON would cost more than the
 * measurement it prepares.
 */
export const serveCatalog = async (catalog: BuiltCatalog): Promise<{ url: string; close: () => Promise<void> }> => {
	const server: Server = createServer(async (req, res) => {
		const path = decodeURIComponent(new URL(req.url ?? "/", "http://localhost").pathname.slice(1));
		const headers = {
			"Access-Control-Allow-Origin": "*",
			"Cross-Origin-Resource-Policy": "cross-origin",
		};
		if (!catalog.files.includes(path)) {
			res.writeHead(404, headers).end();
			return;
		}
		res.writeHead(200, { ...headers, "Content-Type": "application/octet-stream" });
		res.end(await readFile(join(catalog.root, path)));
	});

	await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
	const { port } = server.address() as AddressInfo;

	return {
		url: `http://127.0.0.1:${port}`,
		close: () => new Promise<void>((resolve) => server.close(() => resolve())),
	};
};
