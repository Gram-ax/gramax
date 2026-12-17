/**
 * A git host on a local port to clone catalogs from and stream their LFS objects: smart HTTP by `git http-backend`,
 * an LFS batch endpoint and LFS downloads. Its repositories are public, as a portal's usually are: anyone reads
 * them, and credentials, when sent, must be the host's token. The batch answers 403 to a `git/*` User-Agent, as
 * github.com does. Downloads answer `Range` with 206, or, for a host that `ignoresRange`, with the whole object and
 * 200.
 */
import { execFileSync, spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type GitSourceData from "@gramax/core/extensions/git/core/model/GitSourceData.schema";

/** `login` is the user name of Basic credentials, when the request carries them. */
export type HostRequest = {
	method: string;
	path: string;
	range: string | null;
	userAgent: string;
	login: string | null;
	status: number;
};

export interface MockGitHost {
	/** `127.0.0.1:<port>`: the domain of a git source. */
	domain: string;
	token: string;
	/** What the host was asked, in order; LFS downloads have paths under `/lfs/`. */
	requests: HostRequest[];
	addRepository(path: string, files: Record<string, string | Buffer>, lfsFiles?: Record<string, Buffer>): void;
	/** A new commit on `master` of a repository `addRepository` made: the files it names, written over the old ones. */
	commit(path: string, files: Record<string, string | Buffer>): void;
	commitToBranch(path: string, branch: string, files: Record<string, string>): void;
	/** While on, the LFS batch answers 500, as a host that is down does. */
	failBatch(failing: boolean): void;
	close(): Promise<void>;
}

/** The host as a git source: its token, the way someone who connected the host would send it. */
export const gitSource = (host: MockGitHost): GitSourceData =>
	({
		sourceType: "Git",
		domain: host.domain,
		protocol: "http",
		token: host.token,
		userName: "e2e",
		userEmail: "e2e@example.test",
		gitServerUsername: "git",
	}) as GitSourceData;

/** Plain git, without the machine's global settings: a commit hook, signing or a git-lfs filter would change what lands. */
const GIT_ENV = {
	GIT_CONFIG_GLOBAL: "/dev/null",
	GIT_CONFIG_NOSYSTEM: "1",
	GIT_AUTHOR_NAME: "e2e",
	GIT_AUTHOR_EMAIL: "e2e@example.test",
	GIT_COMMITTER_NAME: "e2e",
	GIT_COMMITTER_EMAIL: "e2e@example.test",
};

const git = (args: string[], cwd: string) =>
	execFileSync("git", args, { cwd, env: { ...process.env, ...GIT_ENV }, stdio: "pipe" });

const writeFiles = (work: string, files: Record<string, string | Buffer>) => {
	for (const [name, content] of Object.entries(files)) {
		const path = join(work, name);
		mkdirSync(dirname(path), { recursive: true });
		writeFileSync(path, content);
	}
};

const lfsPointer = (bytes: Buffer) =>
	`version https://git-lfs.github.com/spec/v1\noid sha256:${createHash("sha256").update(bytes).digest("hex")}\nsize ${bytes.length}\n`;

const readBody = async (req: IncomingMessage) => {
	const chunks: Buffer[] = [];
	for await (const chunk of req) chunks.push(chunk as Buffer);
	return Buffer.concat(chunks);
};

const HEADER_END = Buffer.from("\r\n\r\n");

export const startMockGitHost = async ({ ignoresRange = false } = {}): Promise<MockGitHost> => {
	const root = mkdtempSync(join(tmpdir(), "gx-e2e-git-host-"));
	const token = randomBytes(16).toString("hex");
	const downloadToken = randomBytes(16).toString("hex");
	const objects = new Map<string, Buffer>();
	const requests: HostRequest[] = [];
	let batchFails = false;
	const backend = join(git(["--exec-path"], root).toString().trim(), "git-http-backend");

	const basicCredentials = (req: IncomingMessage) => {
		const header = req.headers.authorization;
		if (!header?.startsWith("Basic ")) return null;
		const credentials = Buffer.from(header.slice(6), "base64").toString();
		const colon = credentials.indexOf(":");
		return { login: credentials.slice(0, colon), password: credentials.slice(colon + 1) };
	};

	const isAuthorized = (req: IncomingMessage) =>
		req.headers.authorization === undefined || basicCredentials(req)?.password === token;

	const smartHttp = async (req: IncomingMessage, res: ServerResponse, url: URL) => {
		const body = await readBody(req);
		const cgi = spawn(backend, [], {
			env: {
				...GIT_ENV,
				PATH: process.env.PATH,
				GIT_PROJECT_ROOT: root,
				GIT_HTTP_EXPORT_ALL: "1",
				REQUEST_METHOD: req.method,
				PATH_INFO: decodeURIComponent(url.pathname),
				QUERY_STRING: url.search.slice(1),
				CONTENT_TYPE: req.headers["content-type"] ?? "",
				CONTENT_LENGTH: String(body.length),
				HTTP_CONTENT_ENCODING: req.headers["content-encoding"] ?? "",
				GIT_PROTOCOL: String(req.headers["git-protocol"] ?? ""),
				REMOTE_USER: "e2e",
				REMOTE_ADDR: "127.0.0.1",
			},
		});
		// git-http-backend may answer and exit before it reads the whole body; its reply on stdout is what counts.
		cgi.stdin.on("error", (error: NodeJS.ErrnoException) => {
			if (error.code !== "EPIPE") throw error;
		});
		cgi.stdin.end(body);
		const chunks: Buffer[] = [];
		for await (const chunk of cgi.stdout) chunks.push(chunk as Buffer);
		const output = Buffer.concat(chunks);
		const split = output.indexOf(HEADER_END);
		let status = 200;
		for (const line of output.subarray(0, split).toString().split("\r\n")) {
			const colon = line.indexOf(":");
			const name = line.slice(0, colon).trim();
			const value = line.slice(colon + 1).trim();
			if (name.toLowerCase() === "status") status = Number.parseInt(value, 10);
			else if (name) res.setHeader(name, value);
		}
		res.statusCode = status;
		res.end(output.subarray(split + HEADER_END.length));
	};

	const batch = async (req: IncomingMessage, res: ServerResponse, origin: string) => {
		const { objects: asked } = JSON.parse((await readBody(req)).toString()) as {
			objects: { oid: string; size: number }[];
		};
		res.setHeader("Content-Type", "application/vnd.git-lfs+json");
		res.end(
			JSON.stringify({
				transfer: "basic",
				objects: asked.map(({ oid, size }) =>
					objects.has(oid)
						? {
								oid,
								size,
								authenticated: true,
								actions: {
									download: {
										href: `${origin}/lfs/${oid}`,
										header: { Authorization: `Bearer ${downloadToken}` },
										expires_in: 3600,
									},
								},
							}
						: { oid, size, error: { code: 404, message: "Object does not exist" } },
				),
			}),
		);
	};

	const download = (req: IncomingMessage, res: ServerResponse, oid: string) => {
		const object = objects.get(oid);
		if (req.headers.authorization !== `Bearer ${downloadToken}`) res.statusCode = 401;
		else if (!object) res.statusCode = 404;
		if (res.statusCode !== 200 || !object) return res.end();

		const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range ?? "");
		if (!range || ignoresRange) {
			res.setHeader("Content-Length", object.length);
			return res.end(object);
		}
		const start = Number(range[1]);
		const end = Math.min(range[2] ? Number(range[2]) : object.length - 1, object.length - 1);
		if (start >= object.length) {
			res.writeHead(416, { "Content-Range": `bytes */${object.length}` });
			return res.end();
		}
		res.writeHead(206, {
			"Content-Range": `bytes ${start}-${end}/${object.length}`,
			"Content-Length": end - start + 1,
		});
		res.end(object.subarray(start, end + 1));
	};

	const route = async (req: IncomingMessage, res: ServerResponse, origin: string) => {
		const url = new URL(req.url ?? "/", origin);
		if (url.pathname.startsWith("/lfs/")) return download(req, res, url.pathname.slice("/lfs/".length));
		if (!isAuthorized(req)) {
			res.writeHead(401, { "WWW-Authenticate": 'Basic realm="e2e"' });
			return res.end();
		}
		if (url.pathname.endsWith("/info/lfs/objects/batch") && req.method === "POST") {
			if (req.headers["user-agent"]?.startsWith("git/")) {
				res.statusCode = 403;
				return res.end();
			}
			if (batchFails) {
				res.statusCode = 500;
				return res.end();
			}
			return batch(req, res, origin);
		}
		if (/\/(info\/refs|git-upload-pack)$/.test(url.pathname)) return smartHttp(req, res, url);
		res.statusCode = 404;
		res.end();
	};

	const server = createServer((req, res) => {
		const origin = `http://${req.headers.host}`;
		res.on("finish", () =>
			requests.push({
				method: req.method ?? "",
				path: new URL(req.url ?? "/", origin).pathname,
				range: req.headers.range ?? null,
				userAgent: req.headers["user-agent"] ?? "",
				login: basicCredentials(req)?.login ?? null,
				status: res.statusCode,
			}),
		);
		route(req, res, origin).catch(() => {
			if (!res.headersSent) res.statusCode = 500;
			res.end();
		});
	});
	await new Promise<void>((listening) => server.listen(0, "127.0.0.1", listening));
	const { port } = server.address() as AddressInfo;

	return {
		domain: `127.0.0.1:${port}`,
		token,
		requests,
		addRepository(path, files, lfsFiles = {}) {
			const work = mkdtempSync(join(tmpdir(), "gx-e2e-git-work-"));
			writeFiles(work, files);
			for (const [name, bytes] of Object.entries(lfsFiles)) {
				writeFiles(work, { [name]: lfsPointer(bytes) });
				objects.set(createHash("sha256").update(bytes).digest("hex"), bytes);
			}
			git(["init", "-q", "-b", "master"], work);
			git(["add", "-A"], work);
			git(["commit", "-q", "-m", "e2e: catalog"], work);
			git(["clone", "-q", "--bare", work, join(root, `${path}.git`)], root);
			rmSync(work, { recursive: true, force: true });
		},
		commit(path, files) {
			const work = mkdtempSync(join(tmpdir(), "gx-e2e-git-work-"));
			git(["clone", "-q", join(root, `${path}.git`), work], root);
			for (const [name, content] of Object.entries(files)) {
				mkdirSync(dirname(join(work, name)), { recursive: true });
				writeFileSync(join(work, name), content);
			}
			git(["add", "-A"], work);
			git(["commit", "-q", "-m", "e2e: change"], work);
			git(["push", "-q", "origin", "HEAD:master"], work);
			rmSync(work, { recursive: true, force: true });
		},
		commitToBranch(path, branch, files) {
			const work = mkdtempSync(join(tmpdir(), "gx-e2e-git-work-"));
			try {
				git(["clone", "-q", join(root, `${path}.git`), work], root);
				const existing = git(["branch", "--remotes", "--list", `origin/${branch}`], work)
					.toString()
					.trim();
				git(["switch", "-C", branch, existing || "origin/master"], work);
				writeFiles(work, files);
				git(["add", "-A"], work);
				git(["commit", "-q", "-m", "e2e: update catalog version"], work);
				git(["push", "-q", "origin", `HEAD:refs/heads/${branch}`], work);
			} finally {
				rmSync(work, { recursive: true, force: true });
			}
		},
		failBatch(failing) {
			batchFails = failing;
		},
		close: () =>
			new Promise<void>((closed) => {
				server.closeAllConnections();
				server.close(() => {
					rmSync(root, { recursive: true, force: true });
					closed();
				});
			}),
	};
};
