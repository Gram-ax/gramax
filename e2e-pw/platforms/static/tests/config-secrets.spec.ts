/**
 * A static site is public, and `gramax-cli build` often runs where the rest of the stack is configured: in a pipeline
 * or on a machine that also holds the settings of a portal. Whatever it reads from the environment for the server's own
 * use must not reach the files it writes.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";

const CLI = resolve(dirname(fileURLToPath(import.meta.url)), "../../../../apps/cli/dist/index.js");

const SECRETS = {
	ADMIN_LOGIN: "sentinel-admin-login",
	ADMIN_PASSWORD: "sentinel-admin-password",
	SHARE_ACCESS_TOKEN: "sentinel-share-token",
	HEALTHCHECK_TOKEN: "sentinel-healthcheck-token",
	COOKIE_SECRET: "sentinel-cookie-secret-0123456789abcdef",
	DOC_READER_MAIL: "sentinel-mail-user",
	DOC_READER_MAIL_PASSWORD: "sentinel-mail-password",
	AI_TOKEN: "sentinel-ai-token",
};

const filesIn = (dir: string): string[] =>
	readdirSync(dir).flatMap((name) => {
		const path = join(dir, name);
		return statSync(path).isDirectory() ? filesIn(path) : [path];
	});

test.describe("Static site built with secrets in the environment", () => {
	let root: string;
	let site: string;

	test.beforeAll(() => {
		root = mkdtempSync(join(tmpdir(), "gx-e2e-cli-secrets-"));
		const catalog = join(root, "catalog");
		site = join(root, "site");
		mkdirSync(catalog);
		writeFileSync(join(catalog, ".doc-root.yaml"), "title: Secrets catalog\nlanguage: en\n");
		writeFileSync(join(catalog, "article.md"), "---\ntitle: Article\n---\n\nSome text.\n");

		execFileSync("node", [CLI, "build", "-s", catalog, "-d", site, "--skip-check"], {
			cwd: root,
			env: { ...process.env, ...SECRETS },
			stdio: "pipe",
		});
	});

	test.afterAll(() => {
		rmSync(root, { recursive: true, force: true });
	});

	test("writes a page with the site's configuration", () => {
		const pages = filesIn(site).filter((path) => path.endsWith(".html"));

		expect(pages.some((page) => readFileSync(page, "utf8").includes("__INITIAL_CONFIG__"))).toBe(true);
	});

	for (const [name, value] of Object.entries(SECRETS)) {
		test(`holds no value of ${name} in any file`, () => {
			const found = filesIn(site).filter((path) => readFileSync(path).includes(value));

			expect(found).toEqual([]);
		});
	}
});
