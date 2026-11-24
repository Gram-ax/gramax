/**
 * `gramax-cli build` of a catalog whose files are in LFS while only their pointers are on the machine,
 * run against the built CLI (`apps/cli/dist`) and a mock LFS server the repository's `origin` points at.
 */
import { execFile, execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { createRequire } from "node:module";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const cliDir = resolve(__dirname, "../../../..");
const dist = join(cliDir, "dist");
const cli = join(dist, "index.js");
const sandbox = join(tmpdir(), `cli-lfs-${Date.now()}-${process.pid}`);

const nativeLoads = () => {
	try {
		createRequire(cli)("gramax-core-native/gramax-core.node");
		return true;
	} catch {
		return false;
	}
};

// The machine's own git config may carry git-lfs filters; the fixture commits pointer text as is.
const gitEnv = { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" };

const git = (cwd: string, ...args: string[]) => {
	try {
		return execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...args], {
			cwd,
			env: gitEnv,
			stdio: "pipe",
		});
	} catch (error) {
		throw new Error(`git ${args.join(" ")} in ${cwd}:\n${(error as { stderr?: Buffer }).stderr ?? error}`);
	}
};

const sha256 = (content: Buffer) => createHash("sha256").update(content).digest("hex");

const png = (label: string) =>
	Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from(label.repeat(64))]);

const pointerOf = (content: Buffer) =>
	`version https://git-lfs.github.com/spec/v1\noid sha256:${sha256(content)}\nsize ${content.length}\n`;

/** An LFS server holding `objects`: answers the batch API and serves the downloads it hands out. */
class MockLfsServer {
	private _server: Server;
	objects = new Map<string, Buffer>();
	denyAccess = false;
	/** When set, the batch request is let in only with exactly this `Authorization`. */
	requiredAuthorization: string | null = null;

	async start() {
		this._server = createServer((req, res) => {
			const chunks: Buffer[] = [];
			req.on("data", (chunk) => chunks.push(chunk));
			req.on("end", () => {
				if (req.method === "POST" && req.url.endsWith("/info/lfs/objects/batch")) {
					if (this.denyAccess) return res.writeHead(401).end();
					// GitLab behind nginx answers 400 to a request with two `Authorization` headers.
					const authorizations = req.rawHeaders.filter(
						(name, index) => index % 2 === 0 && name.toLowerCase() === "authorization",
					);
					if (authorizations.length > 1) return res.writeHead(400).end();
					if (this.requiredAuthorization && req.headers.authorization !== this.requiredAuthorization)
						return res.writeHead(401).end();
					const { objects } = JSON.parse(Buffer.concat(chunks).toString()) as {
						objects: { oid: string; size: number }[];
					};
					res.writeHead(200, { "Content-Type": "application/vnd.git-lfs+json" });
					return res.end(
						JSON.stringify({
							transfer: "basic",
							objects: objects.map(({ oid, size }) => ({
								oid,
								size,
								actions: { download: { href: `${this.url}/objects/${oid}` } },
							})),
						}),
					);
				}
				const object = req.method === "GET" && this.objects.get(req.url.replace("/objects/", ""));
				if (!object) return res.writeHead(404).end();
				res.writeHead(200).end(object);
			});
		});
		await new Promise<void>((done) => this._server.listen(0, "127.0.0.1", done));
	}

	get url() {
		return `http://127.0.0.1:${(this._server.address() as AddressInfo).port}`;
	}

	stop() {
		return new Promise<void>((done) => this._server.close(() => done()));
	}
}

const server = new MockLfsServer();

/**
 * `<ws>/docs` as `git clone` leaves it with `GIT_LFS_SKIP_SMUDGE=1`: every LFS file is a pointer, and no
 * object is in `.git/lfs`. Each image version is on the mock server.
 */
let fixtureSeq = 0;
const createFixture = (images: Buffer[], docRoot = "title: Docs\n", origin = `${server.url}/docs.git`) => {
	const dir = join(sandbox, `ws-${++fixtureSeq}`, "docs");
	mkdirSync(dir, { recursive: true });
	git(dir, "init", "-q", "-b", "master");
	git(dir, "remote", "add", "origin", origin);
	writeFileSync(join(dir, ".doc-root.yaml"), docRoot);
	writeFileSync(join(dir, ".gitattributes"), "*.png filter=lfs diff=lfs merge=lfs -text\n");
	writeFileSync(join(dir, "home.md"), "---\ntitle: Home\n---\n\nHello\n\n![](./img.png)\n");
	images.forEach((image, index) => {
		server.objects.set(sha256(image), image);
		writeFileSync(join(dir, "img.png"), pointerOf(image));
		git(dir, "add", "-A");
		git(dir, "commit", "-qm", `image ${index + 1}`);
		if (index < images.length - 1) git(dir, "tag", `release-${index + 1}.0`);
	});
	return dir;
};

// Async: the mock server lives in this process and has to answer while the build runs.
const build = (source: string, out: string, env: NodeJS.ProcessEnv = {}) => buildWith(cli, source, out, env);
const buildVersions = (source: string, out: string) => buildWith(cli, source, out, {}, "--versions");
const buildWith = (entry: string, source: string, out: string, env: NodeJS.ProcessEnv, ...flags: string[]) =>
	new Promise<{ status: number; output: string }>((done) => {
		execFile(
			"node",
			[entry, "build", "-s", source, "-d", out, "--skip-check", ...flags],
			{ env: { ...process.env, ...env } },
			(error, stdout, stderr) =>
				done({ status: error ? ((error.code as number) ?? 1) : 0, output: stdout + stderr }),
		);
	});

beforeAll(async () => {
	if (!existsSync(cli)) execFileSync("bun", ["run", "--cwd", cliDir, "build"], { stdio: "inherit" });
	rmSync(sandbox, { recursive: true, force: true });
	mkdirSync(sandbox, { recursive: true });
	await server.start();
}, 600_000);

afterAll(async () => {
	await server.stop();
	rmSync(sandbox, { recursive: true, force: true });
});

beforeEach(() => {
	server.denyAccess = false;
	server.requiredAuthorization = null;
});

describe("gramax-cli build with LFS files present only as pointers", () => {
	const withNative = nativeLoads() ? test : test.skip;

	withNative(
		"the build downloads the missing object and ships the file itself",
		async () => {
			const image = png("head");
			const out = join(sandbox, "out-pointer");
			const { status, output } = await build(createFixture([image]), out);
			expect(output).not.toContain("ERROR");
			expect(status).toBe(0);
			expect(sha256(readFileSync(join(out, "docs", "img.png")))).toBe(sha256(image));
		},
		180_000,
	);

	withNative(
		"--versions: a version gets its own file, not the pointer of the object the clone did not fetch",
		async () => {
			const v1 = png("version one");
			const head = png("head");
			const out = join(sandbox, "out-versions");
			const { status, output } = await buildVersions(
				createFixture([v1, head], 'title: Docs\nversions:\n  - "release-*"\n'),
				out,
			);
			expect(output).not.toContain("ERROR");
			expect(status).toBe(0);
			expect(sha256(readFileSync(join(out, "versions", "release-1.0", "docs", "img.png")))).toBe(sha256(v1));
		},
		180_000,
	);

	withNative(
		"CI clone with credentials in the remote URL: they alone authorize the pull",
		async () => {
			server.requiredAuthorization = `Basic ${Buffer.from("gitlab-ci-token:job-token").toString("base64")}`;
			const image = png("ci");
			const origin = `${server.url.replace("://", "://gitlab-ci-token:job-token@")}/docs.git`;
			const out = join(sandbox, "out-ci");
			const { status, output } = await build(createFixture([image], undefined, origin), out);
			expect(output).not.toContain("ERROR");
			expect(status).toBe(0);
			expect(sha256(readFileSync(join(out, "docs", "img.png")))).toBe(sha256(image));
		},
		180_000,
	);

	withNative(
		"a remote without credentials: the token from LFS_TOKEN authorizes the pull",
		async () => {
			server.requiredAuthorization = `Basic ${Buffer.from("oauth2:lfs-token").toString("base64")}`;
			const image = png("token");
			const out = join(sandbox, "out-token");
			const { status, output } = await build(createFixture([image]), out, { LFS_TOKEN: "lfs-token" });
			expect(output).not.toContain("ERROR");
			expect(status).toBe(0);
			expect(sha256(readFileSync(join(out, "docs", "img.png")))).toBe(sha256(image));
		},
		180_000,
	);

	withNative(
		"LFS storage denies access: the build fails naming the file and what to do, nothing ships a pointer",
		async () => {
			server.denyAccess = true;
			const image = png("denied");
			const out = join(sandbox, "out-denied");
			const { status, output } = await build(createFixture([image]), out);
			expect(status).not.toBe(0);
			expect(output).toContain(
				`Не удалось скачать LFS-файл docs/img.png (sha256:${sha256(image).slice(0, 6)}…): нет доступа к хранилищу LFS.`,
			);
			expect(output).toContain("Проверьте токен в LFS_TOKEN или выполните git lfs pull перед сборкой.");
			expect(existsSync(join(out, "docs", "img.png"))).toBe(false);
		},
		180_000,
	);

	test("package without a loadable native module: the build fails instead of shipping the pointer", async () => {
		// An install where npm skipped the optional dependency, as in `versions.int.test.ts`.
		const stripped = join(sandbox, "install-no-native");
		cpSync(dist, stripped, { recursive: true });
		const workspaceModules = resolve(cliDir, "../../node_modules");
		mkdirSync(join(stripped, "node_modules"));
		for (const name of readdirSync(workspaceModules).filter((name) => name !== "gramax-core-native"))
			symlinkSync(join(workspaceModules, name), join(stripped, "node_modules", name));

		const image = png("no native");
		const out = join(sandbox, "out-no-native");
		const { status, output } = await buildWith(join(stripped, "index.js"), createFixture([image]), out, {});
		expect(status).not.toBe(0);
		expect(output).toContain(
			`Не удалось скачать LFS-файл docs/img.png (sha256:${sha256(image).slice(0, 6)}…): в этой установке нет git`,
		);
		expect(output).toContain("Выполните git lfs pull перед сборкой.");
		expect(existsSync(join(out, "docs", "img.png"))).toBe(false);
	}, 180_000);
});
