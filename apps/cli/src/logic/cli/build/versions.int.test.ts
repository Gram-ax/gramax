/**
 * Smoke for `gramax-cli build --versions`, run against the built CLI (`apps/cli/dist`): one site per
 * resolved ref under `versions/<ref>/` plus one for HEAD, no change without the flag, and the user
 * errors that stop the build before anything lands in the destination.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const cliDir = resolve(__dirname, "../../../..");
const dist = join(cliDir, "dist");
const cli = join(dist, "index.js");
const sandbox = join(tmpdir(), `cli-versions-${Date.now()}-${process.pid}`);

const nativeLoads = () => {
	try {
		createRequire(cli)("gramax-core-native/gramax-core.node");
		return true;
	} catch {
		return false;
	}
};

const git = (cwd: string, ...args: string[]) => {
	try {
		return execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...args], { cwd, stdio: "pipe" });
	} catch (error) {
		// execFileSync reports only "Command failed"; git's own reason sits in stderr and is what we need.
		throw new Error(`git ${args.join(" ")} in ${cwd}:\n${(error as { stderr?: Buffer }).stderr ?? error}`);
	}
};

const writeCatalog = (dir: string, home: string, docRoot = 'title: Docs\nversions:\n  - "release-*"\n') => {
	mkdirSync(dir, { recursive: true });
	writeFileSync(join(dir, ".doc-root.yaml"), docRoot);
	writeFileSync(join(dir, "home.md"), `---\ntitle: Home\n---\n\n${home}\n`);
};

/**
 * `<ws>/docs`: tags release-1.0 and release-2.0 on older commits, HEAD on master one commit ahead.
 * Every call gets its own workspace — a second `git init` over the first fixture would trip on the
 * tags it already carries, and the failure would look like a product defect.
 */
let fixtureSeq = 0;
const createFixture = () => {
	const dir = join(sandbox, `ws-${++fixtureSeq}`, "docs");
	writeCatalog(dir, "Hello v1");
	git(dir, "init", "-q", "-b", "master");
	git(dir, "add", "-A");
	git(dir, "commit", "-qm", "v1");
	git(dir, "tag", "release-1.0");
	writeCatalog(dir, "Hello v2");
	git(dir, "add", "-A");
	git(dir, "commit", "-qm", "v2");
	git(dir, "tag", "release-2.0");
	writeCatalog(dir, "Hello HEAD");
	git(dir, "add", "-A");
	git(dir, "commit", "-qm", "head");
	return dir;
};

const build = (entry: string, source: string, out: string, ...flags: string[]) => {
	const result = spawnSync("node", [entry, "build", "-s", source, "-d", out, "--skip-check", ...flags], {
		encoding: "utf8",
	});
	return { status: result.status, output: result.stdout + result.stderr };
};

const readPage = (out: string, ...segments: string[]) => readFileSync(join(out, ...segments, "index.html"), "utf8");

const commit = (dir: string, message: string) => {
	git(dir, "add", "-A");
	git(dir, "commit", "-qm", message);
};

beforeAll(() => {
	if (!existsSync(cli)) execFileSync("bun", ["run", "--cwd", cliDir, "build"], { stdio: "inherit" });
	rmSync(sandbox, { recursive: true, force: true });
	mkdirSync(sandbox, { recursive: true });
}, 600_000);

afterAll(() => rmSync(sandbox, { recursive: true, force: true }));

describe("gramax-cli build --versions", () => {
	const withNative = nativeLoads() ? test : test.skip;

	withNative(
		"builds a site per resolved version under versions/ plus HEAD, HEAD owns the root redirect",
		() => {
			const out = join(sandbox, "out-versions");
			const { status, output } = build(cli, createFixture(), out, "--versions");
			if (status !== 0) throw new Error(`CLI build failed with status ${status}:\n${output}`);

			expect(readdirSync(out).filter((name) => name.startsWith("docs"))).toEqual(["docs"]);
			expect(readdirSync(join(out, "versions")).sort()).toEqual(["release-1.0", "release-2.0"]);
			// A version has no directory on disk -- its files are read from the git tree. When that goes
			// through the disk instead, the site is still rendered but arrives without them.
			const shape = (name: string) =>
				readdirSync(join(out, name))
					.map((file) => file.replace(/^data\.\w+\.js$/, "data.js").replace(/^\w+\.zip$/, "articles.zip"))
					.sort();
			expect(shape("versions/release-1.0/docs")).toEqual(shape("docs"));

			const v1 = readPage(out, "versions", "release-1.0", "docs", "home");
			expect(v1).toContain("Hello v1");
			// The version is the site's directory, not the catalog's name: inside the page the catalog,
			// its paths and its files are addressed exactly as in the unversioned site.
			expect(v1).toContain('"name":"docs"');
			expect(v1).not.toContain("docs~");
			expect(v1).toContain('<script src="versions/release-1.0/docs/data.');
			expect(v1).toContain('window.__VERSION_PREFIX__ = "versions/release-1.0";');
			// `versions/release-1.0/docs/home/` is four levels below the root the assets are shared from.
			expect(v1).toContain('<base href="./../../../../.">');

			expect(readPage(out, "versions", "release-2.0", "docs", "home")).toContain("Hello v2");
			expect(readPage(out, "docs", "home")).toContain("Hello HEAD");
			expect(readPage(out, "docs", "home")).toContain('"currentBranch":"master"');
			// A version site leads back to the same branch, so it has to know it too.
			expect(v1).toContain('"currentBranch":"master"');
			// Every site of the build offers the versions it writes.
			for (const page of [readPage(out, "docs", "home"), v1])
				for (const version of ["release-1.0", "release-2.0"])
					expect(page).toMatch(new RegExp(`"resolvedVersions":\\[[^\\]]*"name":"${version}"`));
			expect(readPage(out, "docs", "home")).not.toContain("__VERSION_PREFIX__");
			expect(readPage(out)).toContain('url=./docs"');
		},
		180_000,
	);

	withNative(
		"a ref with a slash is a version whose directory is that many levels deep",
		() => {
			const dir = join(sandbox, "slash", "docs");
			writeCatalog(dir, "Hello 2026.7", 'title: Docs\nversions:\n  - "release/*"\n');
			git(dir, "init", "-q", "-b", "master");
			commit(dir, "v2026.7");
			git(dir, "tag", "release/2026.7");
			writeCatalog(dir, "Hello HEAD", 'title: Docs\nversions:\n  - "release/*"\n');
			commit(dir, "head");

			const out = join(sandbox, "out-slash");
			const { status, output } = build(cli, dir, out, "--versions");
			expect(output).not.toContain("пропущены");
			expect(status).toBe(0);

			const page = readPage(out, "versions", "release", "2026.7", "docs", "home");
			expect(page).toContain("Hello 2026.7");
			expect(page).toContain('"name":"docs"');
			expect(page).not.toContain("docs~");
			expect(page).toContain('window.__VERSION_PREFIX__ = "versions/release/2026.7";');
			expect(readPage(out, "docs", "home")).toContain("Hello HEAD");
		},
		180_000,
	);

	withNative(
		"a link inside a version leads to the version's own page, and the file it links is in the version",
		() => {
			const dir = join(sandbox, "links", "docs");
			const writeVersion = (label: string) => {
				writeCatalog(dir, "[Other](./other)\n\n[File](./file.pdf)");
				writeFileSync(join(dir, "other.md"), `---\ntitle: Other\n---\n\nOther ${label}\n`);
				writeFileSync(join(dir, "file.pdf"), `%PDF-1.4 ${label}`);
			};
			writeVersion("v1");
			git(dir, "init", "-q", "-b", "master");
			commit(dir, "v1");
			git(dir, "tag", "release-1.0");
			writeVersion("HEAD");
			commit(dir, "head");

			const out = join(sandbox, "out-links");
			const { status } = build(cli, dir, out, "--versions");
			expect(status).toBe(0);

			const version = join(out, "versions", "release-1.0", "docs");
			// The article's own link, not the navigation's, which always led to the version's page.
			expect(readPage(version, "home")).toContain('<a href="./versions/release-1.0/docs/other">Other</a>');
			expect(readPage(version, "other")).toContain("Other v1");
			expect(readFileSync(join(version, "file.pdf"), "utf8")).toBe("%PDF-1.4 v1");
		},
		180_000,
	);

	withNative(
		"each site renders its own article and resources, the version built first leaves HEAD untouched",
		() => {
			const dir = join(sandbox, "own", "docs");
			const writeVersion = (label: string) => {
				writeCatalog(dir, `Hello ${label}\n\n![](./img.png)`);
				writeFileSync(join(dir, "img.png"), `PNG ${label}`);
			};
			writeVersion("v1");
			git(dir, "init", "-q", "-b", "master");
			commit(dir, "v1");
			git(dir, "tag", "release-1.0");
			writeVersion("HEAD");
			commit(dir, "head");

			const out = join(sandbox, "out-own");
			const { status } = build(cli, dir, out, "--versions");
			expect(status).toBe(0);

			// The catalog root opens the version's own article, not HEAD's, which shares its name.
			const versionRoot = readPage(out, "versions", "release-1.0", "docs");
			expect(versionRoot).toContain("Hello v1");
			expect(versionRoot).not.toContain("Hello HEAD");

			// HEAD is built after the version: its article must not keep what the version parsed into it.
			const head = readPage(out, "docs", "home");
			expect(head).toContain("Hello HEAD");
			expect(head).not.toContain("versions/release-1.0");
			expect(readFileSync(join(out, "docs", "img.png"), "utf8")).toBe("PNG HEAD");
			expect(existsSync(join(out, "docs", "versions"))).toBe(false);
			expect(readFileSync(join(out, "versions", "release-1.0", "docs", "img.png"), "utf8")).toBe("PNG v1");
		},
		180_000,
	);

	withNative(
		"a ref name with characters HTML and URLs give meaning to reaches the page escaped",
		() => {
			const tag = 'v1"#%<b>&x';
			const dir = join(sandbox, "special", "docs");
			writeCatalog(dir, "Hello special", 'title: Docs\nversions:\n  - "v*"\n');
			git(dir, "init", "-q", "-b", "master");
			commit(dir, "v1");
			git(dir, "tag", tag);
			writeCatalog(dir, "Hello HEAD", 'title: Docs\nversions:\n  - "v*"\n');
			commit(dir, "head");

			const css = join(sandbox, "special", "custom.css");
			writeFileSync(css, "body { --marker: 1; }\n");

			const out = join(sandbox, "out-special");
			const { status } = build(cli, dir, out, "--versions", "--custom-css", css);
			expect(status).toBe(0);

			const page = readPage(out, "versions", tag, "docs", "home");
			expect(page).toContain("Hello special");
			expect(page).not.toContain(tag);

			const urlPrefix = "versions/v1%22%23%25%3Cb%3E%26x";
			expect(page).toContain(`window.__VERSION_PREFIX__ = "${urlPrefix}";`);
			const dataScript = page.match(/<script src="([^"]+\/data\.\w+\.js)">/)?.[1] ?? "";
			expect(dataScript.startsWith(`${urlPrefix}/docs/`)).toBe(true);
			expect(existsSync(join(out, ...dataScript.split("/").map(decodeURIComponent)))).toBe(true);

			// The style tag is a URL too: the prefix is encoded there, while the file it points at
			// lies under the raw ref name -- a static host decodes the URL before it looks for it.
			const styleHref = page.match(/<link id="custom-style-link"[^>]+href="([^"]+)"/)?.[1] ?? "";
			expect(styleHref).toBe(`${urlPrefix}/docs/styles.css`);
			expect(existsSync(join(out, ...styleHref.split("/").map(decodeURIComponent)))).toBe(true);
		},
		180_000,
	);

	withNative(
		"catalog folder named `versions`: error, nothing is written",
		() => {
			const dir = join(sandbox, "collision", "versions");
			writeCatalog(dir, "Hello");
			git(dir, "init", "-q", "-b", "master");
			commit(dir, "v1");
			git(dir, "tag", "release-1.0");
			const out = join(sandbox, "out-collision");
			const { status, output } = build(cli, dir, out, "--versions");
			expect(status).not.toBe(0);
			expect(existsSync(out)).toBe(false);
			expect(output).toContain("Папка каталога называется versions");
			expect(output).toContain("Переименуйте папку каталога или уберите --versions.");
		},
		180_000,
	);

	test("without the flag a catalog with `versions` still builds a single unversioned site", () => {
		const out = join(sandbox, "out-plain");
		const { status } = build(cli, createFixture(), out);
		expect(status).toBe(0);
		expect(readdirSync(out).sort()).not.toContain("versions");
		expect(readdirSync(out).filter((name) => name.startsWith("docs"))).toEqual(["docs"]);
		expect(readPage(out, "docs", "home")).toContain('"resolvedVersions":null');
		expect(readPage(out, "docs", "home")).not.toContain("__VERSION_PREFIX__");
		expect(readPage(out, "docs", "home")).not.toContain("currentBranch");
	}, 180_000);

	withNative(
		"shallow single-branch clone: no version resolves, nothing is written",
		() => {
			const shallow = join(sandbox, "shallow", "docs");
			git(sandbox, "clone", "-q", "--depth", "1", "--single-branch", `file://${createFixture()}`, shallow);
			const out = join(sandbox, "out-shallow");
			const { status, output } = build(cli, shallow, out, "--versions");
			expect(status).not.toBe(0);
			expect(existsSync(out)).toBe(false);
			expect(output).toContain("Ни одна версия не найдена");
			expect(output).toContain('versions: ["release-*"], подходящих веток и тегов в репозитории нет.');
			expect(output).toContain("--depth 1 --single-branch оставляет одну ветку");
		},
		180_000,
	);

	withNative(
		"catalog without the `versions` property: error, nothing is written",
		() => {
			const dir = join(sandbox, "noversions", "docs");
			writeCatalog(dir, "Hello", "title: Docs\n");
			git(dir, "init", "-q", "-b", "master");
			git(dir, "add", "-A");
			git(dir, "commit", "-qm", "init");
			const out = join(sandbox, "out-noversions");
			const { status, output } = build(cli, dir, out, "--versions");
			expect(status).not.toBe(0);
			expect(existsSync(out)).toBe(false);
			expect(output).toContain("Флаг --versions передан, но у каталога не задано свойство versions");
			expect(output).toContain("Добавьте маски веток и тегов в .doc-root.yaml.");
		},
		180_000,
	);

	test("package without a loadable native module: error naming the platform, nothing is written", () => {
		// An install where npm skipped the optional dependency: dist outside the repository, so resolution
		// never reaches the workspace link, next to every package of the workspace but gramax-core-native.
		const stripped = join(sandbox, "install-no-native");
		cpSync(dist, stripped, { recursive: true });
		const workspaceModules = resolve(cliDir, "../../node_modules");
		mkdirSync(join(stripped, "node_modules"));
		for (const name of readdirSync(workspaceModules).filter((name) => name !== "gramax-core-native"))
			symlinkSync(join(workspaceModules, name), join(stripped, "node_modules", name));
		const out = join(sandbox, "out-no-native");
		const { status, output } = build(join(stripped, "index.js"), createFixture(), out, "--versions");
		expect(status).not.toBe(0);
		expect(existsSync(out)).toBe(false);
		expect(output).toContain("Сборка версий недоступна: не загружается нативный модуль gramax-core-native");
		expect(output).toContain(`текущая платформа -- ${process.platform} ${process.arch}.`);
		expect(output).toContain("Уберите --versions, чтобы собрать один сайт по текущему состоянию папки.");
	}, 180_000);
});
