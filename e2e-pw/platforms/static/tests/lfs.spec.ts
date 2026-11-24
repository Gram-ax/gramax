/**
 * A site built from a clone that holds only LFS pointers — `GIT_LFS_SKIP_SMUDGE=1`, a CI image without
 * git-lfs, a `--versions` build whose versions `git clone` never fetched objects for — shows the files
 * themselves: the build pulls what is missing from the repository's LFS storage, or fails saying so.
 *
 * The shared site the `static-e2e-pw` job builds cannot show the version case — its fixture has no file
 * that changed after a tag — so these cases build their own catalog: a throwaway GitLab repository whose
 * picture and video are stored in LFS by GitLab itself, one of each at tag `v1` and others after it. Each
 * case gets its own clone, so every build starts from pointers.
 *
 * Next to them, a site built from a catalog whose video is a plain file, outside LFS, ships that file as it is.
 */
import { execFile, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, type Page } from "@playwright/test";
import { baseTest } from "@static/fixtures/base.fixture";
import {
	commitFiles,
	commitToRemote,
	createProject,
	createRemoteTag,
	deleteProject,
	nextTempRepoName,
	type TempRepo,
} from "@utils/gitlab";
import { gotoWhenReady } from "@utils/navigation";
import { env } from "@utils/utils";
import {
	expectMetadata,
	expectPlaysPast,
	recordRanges,
	seekVideo,
	videoPlayer,
	videoPlayerFrame,
} from "@utils/videoPlayer";

/** The CLI the job builds; a local run may point at an install whose native module is built from the branch. */
const cli =
	process.env.GX_E2E_STATIC_CLI ?? fileURLToPath(new URL("../../../../apps/cli/dist/index.js", import.meta.url));

/** The clone's directory, and therefore the catalog's name in the site's addresses. */
const CATALOG = "lfs-pictures";
const VERSION = "v1";

type Picture = { width: number; height: number; bytes: Buffer };

const picture = (width: number, height: number, base64: string): Picture => ({
	width,
	height,
	bytes: Buffer.from(base64, "base64"),
});

/** Red, 32×24: the picture at tag `v1`. */
const VERSION_PICTURE = picture(
	32,
	24,
	"iVBORw0KGgoAAAANSUhEUgAAACAAAAAYCAIAAAAUMWhjAAAAJElEQVR42mO4o6FBU8QwasGoBaMWjFowasGoBaMWjFowNCwAAEUJhC7KDcQyAAAAAElFTkSuQmCC",
);

/** Blue, 48×36: the picture that replaced it after the tag. */
const HEAD_PICTURE = picture(
	48,
	36,
	"iVBORw0KGgoAAAANSUhEUgAAADAAAAAkCAIAAABAJy5dAAAAM0lEQVR42u3OAQkAAAgDsMcxjv0xjDUUBguwVM8pERISEhISEhISEhISEhISEhISEvoUWu5e93kxDH3hAAAAAElFTkSuQmCC",
);

type Clip = { duration: number; bytes: Buffer };

const clip = (duration: number, file: string): Clip => ({
	duration,
	bytes: readFileSync(fileURLToPath(new URL(`./data/${file}`, import.meta.url))),
});

/** A test pattern of 6 s: the video at tag `v1`. */
const VERSION_CLIP = clip(6, "clip-v1.webm");

/**
 * Noise of 8 s: the video after the tag. Noise does not compress, so the file is large enough that the player
 * does not hold all of it after reading the metadata, and a seek has to ask the server for more.
 */
const HEAD_CLIP = clip(8, "clip-head.webm");

const sha256 = (content: Buffer) => createHash("sha256").update(content).digest("hex");

const run = (command: string, args: string[], options: { cwd: string; env?: NodeJS.ProcessEnv }) =>
	new Promise<{ status: number; output: string }>((done) => {
		// The CLI prints its spans to stdout, one JSON line each: too much for the default 1 MB buffer, and
		// noise around the lines a failed case has to show.
		execFile(command, args, { ...options, maxBuffer: 256 * 1024 * 1024 }, (error, stdout, stderr) => {
			const output = `${stdout}${stderr}`
				.split("\n")
				.filter((line) => !line.startsWith("{"))
				.join("\n");
			done({ status: error ? Number(error.code ?? 1) : 0, output });
		});
	});

const pagesUnder = (dir: string) =>
	existsSync(dir)
		? readdirSync(dir, { recursive: true, encoding: "utf8" }).filter((file) => file.endsWith(".html"))
		: [];

/** `git clone` as a machine without git-lfs leaves it: every LFS file is its pointer. */
const cloneWithoutObjects = async (url: string, workspace: string) => {
	const clone = await run("git", ["clone", "-q", url, CATALOG], {
		cwd: workspace,
		env: { ...process.env, GIT_LFS_SKIP_SMUDGE: "1", GIT_TERMINAL_PROMPT: "0" },
	});
	expect(clone.status, clone.output).toBe(0);
	// A clone that already holds the files leaves the build nothing to pull, and the case proves nothing.
	for (const file of ["img.png", "clip.webm"])
		expect(readFileSync(join(workspace, CATALOG, file), "utf8")).toMatch(/^version https:\/\/git-lfs/);
};

/** Without `LFS_TOKEN`: what authorizes the pull is the remote URL, as in a CI clone. */
const build = (workspace: string, out: string, flags: string[] = [], catalog = CATALOG) => {
	const { LFS_TOKEN: _, ...buildEnv } = process.env;
	return run("node", [cli, "build", "-s", catalog, "-d", out, "--skip-check", ...flags], {
		cwd: workspace,
		env: buildEnv,
	});
};

/** Serves `dir` the way the job serves the shared site, on a port the system picks. */
const serve = async (dir: string) => {
	const server = spawn("spa", ["static", "-d", dir], { env: { ...process.env, PORT: "0" } });
	const port = await new Promise<string>((resolve, reject) => {
		let log = "";
		server.stdout.on("data", (chunk) => {
			log += chunk;
			const listening = /listening on \S+:(\d+)/.exec(log);
			if (listening?.[1]) resolve(listening[1]);
		});
		server.on("error", reject);
		server.on("exit", (code) => reject(new Error(`spa exited with ${code} before listening:\n${log}`)));
	});

	return {
		url: `http://127.0.0.1:${port}`,
		stop: () =>
			new Promise<void>((done) => (server.exitCode === null ? server.once("exit", () => done()).kill() : done())),
	};
};

type Workers = {
	/** The catalog on GitLab, and a clone URL that carries the token the way a CI clone carries its job token. */
	lfsCatalog: { repo: TempRepo; cloneUrl: string };
	workDir: string;
	/** A site built without `--versions`. */
	singleSite: string;
	/** A site built with `--versions`: the unversioned site at the root, `v1` under `versions/`. */
	versionedSite: string;
	/** A site built from a local catalog whose video is a plain file. */
	plainVideoSite: string;
};

const PLAIN_CATALOG = "plain-video";

const test = baseTest.extend<object, Workers>({
	plainVideoSite: [
		async ({ workDir }, use) => {
			const workspace = mkdtempSync(join(workDir, "plain-"));
			const catalog = join(workspace, PLAIN_CATALOG);
			const out = join(workspace, "site");
			mkdirSync(catalog);
			writeFileSync(join(catalog, ".doc-root.yaml"), "title: Plain video\n");
			writeFileSync(join(catalog, "other.md"), "---\ntitle: Other\norder: 1\n---\n\nNo video here.\n");
			writeFileSync(
				join(catalog, "video.md"),
				'---\ntitle: Video\norder: 2\n---\n\n<video path="./clip.webm" title="Clip" />\n',
			);
			writeFileSync(join(catalog, "clip.webm"), HEAD_CLIP.bytes);

			const { status, output } = await build(workspace, out, [], PLAIN_CATALOG);
			expect(status, output).toBe(0);

			const server = await serve(out);
			await use(server.url);
			await server.stop();
		},
		{ scope: "worker", timeout: 300_000 },
	],

	workDir: [
		// biome-ignore lint/correctness/noEmptyPattern: Playwright requires the object-destructuring form even with no fixtures used
		async ({}, use) => {
			const dir = mkdtempSync(join(tmpdir(), "gx-e2e-lfs-"));
			await use(dir);
			rmSync(dir, { recursive: true, force: true });
		},
		{ scope: "worker" },
	],

	lfsCatalog: [
		// biome-ignore lint/correctness/noEmptyPattern: Playwright requires the object-destructuring form even with no fixtures used
		async ({}, use, workerInfo) => {
			const repo = await createProject(nextTempRepoName(workerInfo.workerIndex));

			try {
				// `.gitattributes` comes first: GitLab stores a committed file in LFS only when the branch it
				// is committed to already routes that path there.
				await commitFiles(
					repo.id,
					{
						".gitattributes":
							"*.png filter=lfs diff=lfs merge=lfs -text\n*.webm filter=lfs diff=lfs merge=lfs -text\n",
						".doc-root.yaml": `title: LFS pictures\nversions:\n  - "${VERSION}"\n`,
						"pictures.md": "---\ntitle: Pictures\norder: 1\n---\n\n![Picture](./img.png)\n",
						"other.md": "---\ntitle: Other\norder: 2\n---\n\nNo picture here.\n",
						"video.md": '---\ntitle: Video\norder: 3\n---\n\n<video path="./clip.webm" title="Clip" />\n',
						"absent.md": '---\ntitle: Absent\norder: 4\n---\n\n<video path="./absent.mp4" />\n',
					},
					"e2e: catalog",
				);
				// Only `create` goes to LFS — an `update` commits the bytes as a plain blob — so the files are
				// replaced by deleting them and creating them anew.
				const createFiles = (files: Record<string, Buffer>, message: string) =>
					commitToRemote(
						repo.id,
						Object.entries(files).map(([filePath, bytes]) => ({
							action: "create" as const,
							content: bytes.toString("base64"),
							encoding: "base64" as const,
							filePath,
						})),
						message,
					);
				await createFiles({ "img.png": VERSION_PICTURE.bytes, "clip.webm": VERSION_CLIP.bytes }, "e2e: v1");
				await createRemoteTag(repo.id, VERSION);
				await commitToRemote(
					repo.id,
					[
						{ action: "delete", filePath: "img.png" },
						{ action: "delete", filePath: "clip.webm" },
					],
					"e2e: drop the files of v1",
				);
				await createFiles({ "img.png": HEAD_PICTURE.bytes, "clip.webm": HEAD_CLIP.bytes }, "e2e: after v1");

				const cloneUrl = new URL(repo.httpUrl);
				cloneUrl.username = "oauth2";
				cloneUrl.password = env("GX_E2E_GIT_TOKEN");

				await use({ repo, cloneUrl: cloneUrl.href });
			} finally {
				// Best effort, as in the web git fixture: the global teardown sweeps what is left behind.
				await deleteProject(repo.id).catch((e) =>
					console.warn(`temp repo teardown: cannot delete ${repo.group}/${repo.name}: ${String(e)}`),
				);
			}
		},
		{ scope: "worker", timeout: 120_000 },
	],

	singleSite: [
		async ({ lfsCatalog, workDir }, use) => {
			const workspace = mkdtempSync(join(workDir, "single-"));
			const out = join(workspace, "site");
			await cloneWithoutObjects(lfsCatalog.cloneUrl, workspace);

			const { status, output } = await build(workspace, out);
			expect(status, output).toBe(0);

			const server = await serve(out);
			await use(server.url);
			await server.stop();
		},
		{ scope: "worker", timeout: 300_000 },
	],

	versionedSite: [
		async ({ lfsCatalog, workDir }, use) => {
			const workspace = mkdtempSync(join(workDir, "versioned-"));
			const out = join(workspace, "site");
			await cloneWithoutObjects(lfsCatalog.cloneUrl, workspace);

			const { status, output } = await build(workspace, out, ["--versions"]);
			expect(status, output).toBe(0);

			const server = await serve(out);
			await use(server.url);
			await server.stop();
		},
		{ scope: "worker", timeout: 300_000 },
	],
});

/**
 * Answers once the article's picture has loaded with the expected dimensions and the file the site
 * serves for it is that picture, byte for byte. A pointer served as `img.png` decodes to nothing, so a
 * broken image never gets past the first check.
 */
const expectPicture = async (page: Page, expected: Picture) => {
	const image = page.getByRole("img", { name: "Picture" });
	await expect(image, "the article shows its picture, not the error of an image that does not decode").toBeVisible();

	await expect
		.poll(() => image.evaluate((img: HTMLImageElement) => `${img.naturalWidth}x${img.naturalHeight}`))
		.toBe(`${expected.width}x${expected.height}`);

	const served = await page.request.get(await image.evaluate((img: HTMLImageElement) => img.currentSrc));
	expect(served.ok()).toBe(true);
	expect(sha256(await served.body())).toBe(sha256(expected.bytes));
};

/**
 * Answers once the article's video has loaded its metadata, plays for as long as `expected` and is served as
 * `expected`, byte for byte. A pointer served as the video never gets its metadata.
 */
const expectClip = async (page: Page, expected: Clip) => {
	const video = videoPlayer(page, "clip.webm");
	await expect(video, "the article shows its video").toBeVisible();

	await expectMetadata(video);
	expect(await video.evaluate((el: HTMLVideoElement) => el.duration)).toBeCloseTo(expected.duration, 1);

	const served = await page.request.get(await video.evaluate((el: HTMLVideoElement) => el.currentSrc));
	expect(served.ok()).toBe(true);
	expect(sha256(await served.body())).toBe(sha256(expected.bytes));
	return video;
};

/** Opens the article with the video from the site's navigation: the browser renders it, not the build. */
const openVideoArticle = async (page: Page) => {
	await page.getByRole("link", { name: "Video", exact: true }).first().click();
	await page.waitForURL(/\/video$/);
};

/**
 * Opens the video of the site at `catalogUrl` on a slow link, which keeps the player from holding the whole file by the
 * time it seeks, as a real reader's would, and seeks past the start: the site answers with those bytes alone.
 */
const expectSeekAnsweredByRange = async (page: Page, catalogUrl: string) => {
	const cdp = await page.context().newCDPSession(page);
	const ranges = recordRanges(page, (url) => url.includes("clip.webm"));
	await gotoWhenReady(page, catalogUrl);
	await cdp.send("Network.emulateNetworkConditions", {
		offline: false,
		latency: 0,
		downloadThroughput: 256 * 1024,
		uploadThroughput: -1,
	});
	await openVideoArticle(page);
	const video = await expectClip(page, HEAD_CLIP);

	const beforeSeek = ranges.length;
	await seekVideo(video, 0.9);

	await expect
		.poll(
			() =>
				ranges
					.slice(beforeSeek)
					.filter(({ asked }) => asked > 0)
					.map(({ status }) => status),
			{ message: "the seek asks for the bytes past the start, and the site answers with them alone" },
		)
		.toContain(206);
};

/**
 * Opens `from` and follows the navigation link to the pictures article, rendered in the browser. A click
 * that beats hydration loads the page anew, and its picture comes from the build, so such a try is redone.
 */
const followLinkToPictures = async (page: Page, from: string) => {
	await expect(async () => {
		await gotoWhenReady(page, from);
		await page.evaluate(() => {
			(window as { sameDocument?: boolean }).sameDocument = true;
		});
		await page.getByRole("navigation").getByRole("link", { name: "Pictures" }).first().click();
		await expect(page).toHaveURL(/\/pictures\/?$/);
		expect(await page.evaluate(() => (window as { sameDocument?: boolean }).sameDocument)).toBe(true);
	}).toPass({ timeout: 60_000 });
};

test.describe("LFS files in a static build from a clone without LFS objects", () => {
	// One worker builds the sites once; the cases only read them.
	test.describe.configure({ mode: "default" });

	test("a single-site build shows the picture itself, not its pointer", async ({ page, singleSite }) => {
		await gotoWhenReady(page, `${singleSite}/${CATALOG}/`);
		await expectPicture(page, HEAD_PICTURE);
	});

	test("a version site shows the picture of its version, the unversioned site the current one", async ({
		page,
		versionedSite,
	}) => {
		await gotoWhenReady(page, `${versionedSite}/versions/${VERSION}/${CATALOG}/`);
		await expectPicture(page, VERSION_PICTURE);

		await gotoWhenReady(page, `${versionedSite}/${CATALOG}/`);
		await expectPicture(page, HEAD_PICTURE);
	});

	test("a single-site build ships the video, and a seek asks the site for a byte range", async ({
		page,
		singleSite,
	}) => {
		await expectSeekAnsweredByRange(page, `${singleSite}/${CATALOG}/`);
	});

	test("a single-site build names a video the catalog does not hold and asks the site for no file", async ({
		page,
		singleSite,
	}) => {
		const asked: string[] = [];
		page.on("request", (request) => {
			if (request.url().includes("absent.mp4")) asked.push(request.url());
		});
		const expectNamedOnly = async () => {
			await expect(page.getByText("absent.mp4", { exact: true })).toBeVisible();
			// biome-ignore lint/plugin: no video of any kind may be on the page, the browser's own player included
			await expect(page.locator("video")).toHaveCount(0);
		};

		// The first page of a site comes rendered by the build rather than by the browser.
		await gotoWhenReady(page, `${singleSite}/${CATALOG}/absent`);
		await expectNamedOnly();

		await gotoWhenReady(page, `${singleSite}/${CATALOG}/`);
		await page.getByRole("link", { name: "Absent", exact: true }).first().click();
		await page.waitForURL(/\/absent$/);
		await expectNamedOnly();
		expect(asked).toEqual([]);
	});

	test("a version site plays the video of its version, the unversioned site the current one", async ({
		page,
		versionedSite,
	}) => {
		await gotoWhenReady(page, `${versionedSite}/versions/${VERSION}/${CATALOG}/`);
		await openVideoArticle(page);
		await expectClip(page, VERSION_CLIP);

		// The first page of a site comes rendered by the build rather than by the browser.
		await gotoWhenReady(page, `${versionedSite}/versions/${VERSION}/${CATALOG}/video`);
		await expectClip(page, VERSION_CLIP);

		await gotoWhenReady(page, `${versionedSite}/${CATALOG}/`);
		await openVideoArticle(page);
		await expectClip(page, HEAD_CLIP);
	});

	test("a version site shows the picture of its version on a page reached by an in-site link", async ({
		page,
		versionedSite,
	}) => {
		await followLinkToPictures(page, `${versionedSite}/versions/${VERSION}/${CATALOG}/other`);
		await expectPicture(page, VERSION_PICTURE);

		await followLinkToPictures(page, `${versionedSite}/${CATALOG}/other`);
		await expectPicture(page, HEAD_PICTURE);
	});

	test("a remote that cannot reach the LFS storage fails the build and ships no pointer", async ({
		lfsCatalog,
		workDir,
	}) => {
		const workspace = mkdtempSync(join(workDir, "denied-"));
		const out = join(workspace, "site");
		await cloneWithoutObjects(lfsCatalog.cloneUrl, workspace);
		// The repository is private: without the token in the URL, its LFS storage lets nobody in.
		const setUrl = await run("git", ["remote", "set-url", "origin", lfsCatalog.repo.httpUrl], {
			cwd: join(workspace, CATALOG),
		});
		expect(setUrl.status, setUrl.output).toBe(0);

		const { status, output } = await build(workspace, out);

		expect(status, output).not.toBe(0);
		expect(output).toContain(
			`Не удалось скачать LFS-файл ${CATALOG}/img.png (sha256:${sha256(HEAD_PICTURE.bytes).slice(0, 6)}…): нет доступа к хранилищу LFS.`,
		);
		expect(output).toContain("Проверьте токен в LFS_TOKEN или выполните git lfs pull перед сборкой.");
		// The build stops while copying files: no page of the catalog is written, and no pointer is among them.
		expect(existsSync(join(out, CATALOG, "img.png"))).toBe(false);
		expect(pagesUnder(join(out, CATALOG))).toEqual([]);
	});
});

test.describe("A video outside LFS in a static build", () => {
	test("is shipped as it is, plays, and a seek asks the site for a byte range", async ({ page, plainVideoSite }) => {
		await expectSeekAnsweredByRange(page, `${plainVideoSite}/${PLAIN_CATALOG}/`);
	});

	test("plays from the Play of the site's own player", async ({ page, plainVideoSite }) => {
		await gotoWhenReady(page, `${plainVideoSite}/${PLAIN_CATALOG}/`);
		await openVideoArticle(page);
		const video = videoPlayer(page, "clip.webm");
		await expectMetadata(video);
		expect(await video.evaluate((el: HTMLVideoElement) => el.controls)).toBe(false);

		await videoPlayerFrame(page, "clip.webm")
			.getByRole("toolbar", { name: "Video controls", exact: true })
			.getByRole("button", { name: "Play", exact: true })
			.click();

		await expectPlaysPast(video, 0.5);
	});
});
