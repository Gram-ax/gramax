/**
 * The portal as the Docker image runs it: `dist` and `package.json` alone, with no repository, `node_modules` or
 * `crates` around (`isolatedPortalDir`). Most of what the server opens beyond its bundle is opened lazily, so a file
 * missing from `dist` shows up only when something uses it. The portal here reads a catalog with an image and a pdf
 * and goes through each of those uses: the page, a Word export of the image (`sharp`) and a search of the pdf's text
 * (pdf.js and its worker), and checks that the native module of `msgpackr` is loaded from `dist`.
 */
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { isolatedPortalDir } from "@utils/isolatedPortal";
import { pdfWith } from "@utils/minimalPdf";
import { startServer } from "@utils/server";

const CATALOG = "runtime-catalog";
const WORD = "quokka";
// 1×1 px.
const PNG = Buffer.from(
	"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
	"base64",
);

const freePort = () =>
	new Promise<number>((resolve, reject) => {
		const probe = createServer();
		probe.once("error", reject);
		probe.listen(0, "127.0.0.1", () => {
			const { port } = probe.address() as { port: number };
			probe.close(() => resolve(port));
		});
	});

const writeCatalog = (root: string) => {
	const dir = join(root, CATALOG);
	mkdirSync(dir);
	writeFileSync(join(dir, ".doc-root.yaml"), "title: Runtime catalog\nlanguage: ru\n");
	writeFileSync(join(dir, "pic.png"), PNG);
	writeFileSync(join(dir, "invoice.pdf"), pdfWith(`${WORD} turbine invoice`));
	writeFileSync(
		join(dir, "billing.md"),
		"---\ntitle: Billing\n---\n\nThe picture ![](./pic.png){width=1px height=1px}\n\nAttached [invoice.pdf](./invoice.pdf) for the quarter.\n",
	);
	const git = (...args: string[]) =>
		execFileSync("git", ["-c", "user.name=e2e", "-c", "user.email=e2e@example.com", ...args], { cwd: dir });
	git("init", "-q");
	git("add", "-A");
	git("commit", "-q", "-m", "catalog");
};

test.describe("portal started from dist alone", () => {
	let root: string;
	let baseURL: string;
	let stop: () => Promise<void>;
	let pid: number | undefined;

	test.beforeAll(async () => {
		root = mkdtempSync(join(tmpdir(), "gx-e2e-runtime-"));
		writeCatalog(root);
		const port = await freePort();
		baseURL = `http://127.0.0.1:${port}`;
		({ stop, pid } = await startServer({
			name: "the isolated portal",
			command: ["bun", "run", "dist/index.js", `--port=${port}`],
			cwd: isolatedPortalDir(),
			env: {
				...process.env,
				COOKIE_SECRET: randomBytes(32).toString("hex"),
				PORT: String(port),
				ROOT_PATH: root,
				PRODUCTION: "true",
			},
			ready: { url: `${baseURL}/health/liveness`, status: 200 },
		}));
	});

	test.afterAll(async () => {
		await stop?.();
		rmSync(root, { recursive: true, force: true });
	});

	test("renders an article", async () => {
		const response = await fetch(`${baseURL}/${CATALOG}/billing`);

		expect(response.status).toBe(200);
		expect(await response.text()).toContain("Billing");
	});

	test("exports an article with an image to Word", async () => {
		const response = await fetch(
			`${baseURL}/api/word?catalogName=${CATALOG}&itemPath=${encodeURIComponent(`${CATALOG}/billing.md`)}&isCategory=false`,
		);

		expect(response.status).toBe(200);
		// A .docx is a zip archive.
		expect(
			Buffer.from(await response.arrayBuffer())
				.subarray(0, 2)
				.toString(),
		).toBe("PK");
	});

	test("finds the text of a pdf", async () => {
		await fetch(`${baseURL}/${CATALOG}/billing`);

		await expect
			.poll(
				async () => {
					const response = await fetch(
						`${baseURL}/api/search/searchCommand?query=${WORD}&catalogName=${CATALOG}&resourceFilter=with`,
					);
					return response.ok ? ((await response.json()) as unknown[]).length : -1;
				},
				{ message: "the search finds the word of the pdf", timeout: 90_000 },
			)
			.toBeGreaterThan(0);
	});

	// `msgpackr` falls back to a JS decoder without a word when its native module is missing: the search index is read
	// slower and nothing else shows it, but the file is mapped into the process when it is there.
	test("loads the native msgpackr module from dist", async () => {
		test.skip(process.platform !== "linux", "reads /proc");

		const maps = readFileSync(`/proc/${pid}/maps`, "utf8");

		expect(maps).toContain(`${isolatedPortalDir()}/dist/node_modules/@msgpackr-extract/`);
	});
});
