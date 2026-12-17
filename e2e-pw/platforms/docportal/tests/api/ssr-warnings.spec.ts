/**
 * The development React writes a warning with the whole component stack to the server's log on every render of what
 * it dislikes, and a portal renders all day: `useLayoutEffect does nothing on the server` once took a quarter of the
 * log of ics-it.gram.ax. The e2e build runs on the development React (`isProduction()` is false for it), so whatever it
 * has to say about a page shows up here. The release build, which says nothing, is checked by
 * `.ci/scripts/smoke-docportal-image.sh`.
 */
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { isolatedPortalDir } from "@utils/isolatedPortal";
import { startServer } from "@utils/server";

const CATALOG = "warnings-catalog";
const LOGIN = "1";
const PASSWORD = "1";

const ARTICLE = `---
title: Article
---

Text with **bold**, \`code\` and a [link](./second).

[note:info:Note]

Inside a note.

[/note]

| Head | Head |
|------|------|
| Cell | Cell |

\`\`\`ts
const answer = 42;
\`\`\`

- [ ] Task
- [x] Done
`;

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
	writeFileSync(join(dir, ".doc-root.yaml"), "title: Warnings catalog\nlanguage: ru\n");
	writeFileSync(join(dir, "article.md"), ARTICLE);
	writeFileSync(join(dir, "second.md"), "---\ntitle: Second\n---\n\nSecond article.\n");
	const git = (...args: string[]) =>
		execFileSync("git", ["-c", "user.name=e2e", "-c", "user.email=e2e@example.com", ...args], { cwd: dir });
	git("init", "-q");
	git("add", "-A");
	git("commit", "-q", "-m", "catalog");
};

test.describe("portal server log", () => {
	let root: string;
	let logFile: string;
	let baseURL: string;
	let stop: () => Promise<void>;

	const reactWarnings = () =>
		readFileSync(logFile, "utf8")
			.split("\n")
			.filter((line) => line.startsWith("Warning: "));

	test.beforeAll(async () => {
		root = mkdtempSync(join(tmpdir(), "gx-e2e-warnings-"));
		logFile = join(root, "server.log");
		mkdirSync(join(root, "data"));
		writeCatalog(join(root, "data"));
		const port = await freePort();
		baseURL = `http://127.0.0.1:${port}`;
		({ stop } = await startServer({
			name: "the portal",
			// To a file, as `startServer` keeps the output to itself.
			command: ["sh", "-c", `exec bun run dist/index.js --port=${port} > "${logFile}" 2>&1`],
			cwd: isolatedPortalDir(),
			env: {
				...process.env,
				PORT: String(port),
				ROOT_PATH: join(root, "data"),
				ADMIN_LOGIN: LOGIN,
				ADMIN_PASSWORD: PASSWORD,
				COOKIE_SECRET: randomBytes(32).toString("hex"),
				// Playwright sets it, and Bun would start each line with a color code.
				FORCE_COLOR: "0",
			},
			ready: { url: `${baseURL}/health/liveness`, status: 200 },
		}));
	});

	test.afterAll(async () => {
		await stop?.();
		rmSync(root, { recursive: true, force: true });
	});

	test("comes from the development React, the one that warns", () => {
		const bundle = readFileSync(join(isolatedPortalDir(), "dist/index.js"), "utf8");

		expect(bundle, "the portal is built by `docportal:build`, without PRODUCTION=true").toContain(
			"does nothing on the server",
		);
	});

	test("has no React warnings after anonymous pages", async () => {
		for (const path of ["/", `/${CATALOG}`, `/${CATALOG}/article`, `/${CATALOG}/second`, "/admin"]) {
			const response = await fetch(`${baseURL}${path}`);
			expect(response.status, path).toBe(200);
			await response.text();
		}

		expect(reactWarnings()).toEqual([]);
	});

	test("has no React warnings after the pages of a signed-in user", async () => {
		const login = await fetch(`${baseURL}/api/auth/assert`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ login: LOGIN, password: PASSWORD }),
			redirect: "manual",
		});
		const cookie = login.headers
			.getSetCookie()
			.map((value) => value.split(";")[0])
			.join("; ");
		expect(cookie).toContain("user=");

		for (const path of ["/", `/${CATALOG}/article`, "/admin"]) {
			const response = await fetch(`${baseURL}${path}`, { headers: { cookie } });
			expect(response.status, path).toBe(200);
			// The page data sits in the HTML as a JSON string inside a script, so its quotes are escaped.
			expect(await response.text(), path).toContain('\\"isLogged\\":true');
		}

		expect(reactWarnings()).toEqual([]);
	});
});
