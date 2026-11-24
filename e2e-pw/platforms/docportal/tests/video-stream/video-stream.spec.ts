/**
 * A portal's reader watches catalog videos the portal does not keep whole: a file outside LFS is read from the
 * portal's bare clone by byte ranges (`article/video/getFile`), an LFS object is streamed from the git host by the
 * media module under `/-/media`, a window of at most 8 MB at a time. A host that does not answer `Range` still shows
 * the video from the portal's disk cache, and one the module cannot stream is pulled by the portal's git and read by
 * ranges from the same cache.
 *
 * The git host is a local one the test starts (`mockGitHost.ts`): GitLab answers `Range` and cannot be made not to,
 * and a host that refuses a `git/*` User-Agent the way github.com does is what keeps the module's own agent honest.
 * The clip is ten megabytes of padding between the two halves of an eight-second video (`paddedMp4.ts`), so a seek
 * into its second half needs bytes past the first window.
 */
import { createHash, randomInt } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { baseTest } from "@docportal/fixtures/base.fixture";
import { setStorageViaApi } from "@docportal/utils";
import { type BrowserContext, expect, type Page } from "@playwright/test";
import {
	expectAnsweredAsAsked,
	expectMetadata,
	expectPlaysPast,
	recordRanges,
	sourceOf,
	videoPlayer,
	videoPlayerFrame,
} from "@utils/videoPlayer";
import { CLIP, MB, PADDING, STREAM_URL, seekAndPlay } from "@utils/videoStream/clip";
import { gitSource, type MockGitHost, startMockGitHost } from "@utils/videoStream/mockGitHost";
import { padMp4 } from "@utils/videoStream/paddedMp4";
import { cloneIntoPortal, openArticle, removeFromPortal, startDocportal } from "./portal";

const WINDOW = 8 * MB;
// Each file its own object: the module keeps windows and modes per object and per host.
const PLAIN_CLIP = padMp4(CLIP, PADDING);
const LFS_CLIP = padMp4(CLIP, PADDING + 1);
const FRAGMENT_CLIP = padMp4(CLIP, PADDING + 2);
const PULLED_CLIP = padMp4(CLIP, PADDING + 4);
const KEPT_CLIP = padMp4(CLIP, PADDING + 5);
const LINKED_CLIP = padMp4(CLIP, PADDING + 6);

const DOC_ROOT = "title: Video stream\nsyntax: xml\n";
const LFS_ATTRIBUTES = "*-lfs.mp4 filter=lfs diff=lfs merge=lfs -text\n*-lfs.m4v filter=lfs diff=lfs merge=lfs -text\n";
const sha256 = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");
const STREAMED = { path: "streamed", title: "Streamed" };
const CLONED = { path: "cloned", title: "Cloned" };
const article = (title: string, order: number, body: string) =>
	`---\ntitle: ${title}\norder: ${order}\n---\n\n${body}\n`;

type Catalog = { host: MockGitHost; name: string };

type Workers = {
	/** A host that answers `Range`, with a video outside LFS, one in a fragment and one the module does not stream. */
	rangeCatalog: Catalog;
	/** A host that answers every download whole. */
	wholeCatalog: Catalog;
};

type Tests = {
	reader: Page;
	/** An LFS video of the range host that nobody has streamed yet: the portal keeps the windows of one it has. */
	unstreamedVideo: Catalog & { clip: Buffer };
};

const uniqueName = (kind: string, worker: number) =>
	`video-${kind}-${worker}-${Math.random().toString(36).slice(2, 8)}`;

const test = baseTest.extend<Tests, Workers>({
	rangeCatalog: [
		async ({ browser }, use, workerInfo) => {
			const host = await startMockGitHost();
			const name = uniqueName("range", workerInfo.workerIndex);
			host.addRepository(
				`gx/${name}`,
				{
					".doc-root.yaml": DOC_ROOT,
					".gitattributes": LFS_ATTRIBUTES,
					"cloned.md": article(CLONED.title, 1, "No video here"),
					"plain.md": article(
						"Plain",
						2,
						'<video path="./clip-plain.mp4" />\n\n<video path="./kept-lfs.mp4" />',
					),
					"clip-plain.mp4": PLAIN_CLIP,
					"host.md": article("Host", 3, 'Before the fragment\n\n<fragment id="clip"/>'),
					".gramax/fragments/clip.md": article("Clip fragment", 1, '<video path="./fragment-lfs.mp4" />'),
					"pulled.md": article("Pulled", 4, '<video path="./clip-lfs.m4v" />'),
					"linked.md": article(
						"Linked",
						5,
						"[The clip](./clip-plain.mp4) and [the one in LFS](./linked-lfs.mp4)",
					),
				},
				{
					".gramax/fragments/fragment-lfs.mp4": FRAGMENT_CLIP,
					"clip-lfs.m4v": PULLED_CLIP,
					"kept-lfs.mp4": KEPT_CLIP,
					"linked-lfs.mp4": LINKED_CLIP,
				},
			);
			await cloneIntoPortal(
				browser,
				workerInfo.project.use.baseURL as string,
				host,
				{ group: "gx", name },
				CLONED,
			);
			await use({ host, name });
			await removeFromPortal(browser, workerInfo.project.use.baseURL as string, name);
			await host.close();
		},
		{ scope: "worker", timeout: 120_000 },
	],

	wholeCatalog: [
		async ({ browser }, use, workerInfo) => {
			const host = await startMockGitHost({ ignoresRange: true });
			const name = uniqueName("whole", workerInfo.workerIndex);
			host.addRepository(
				`gx/${name}`,
				{
					".doc-root.yaml": DOC_ROOT,
					".gitattributes": LFS_ATTRIBUTES,
					"streamed.md": article("Streamed", 1, '<video path="./clip-lfs.mp4" />'),
				},
				{ "clip-lfs.mp4": LFS_CLIP },
			);
			await cloneIntoPortal(
				browser,
				workerInfo.project.use.baseURL as string,
				host,
				{ group: "gx", name },
				STREAMED,
			);
			await use({ host, name });
			await removeFromPortal(browser, workerInfo.project.use.baseURL as string, name);
			await host.close();
		},
		{ scope: "worker", timeout: 120_000 },
	],

	unstreamedVideo: [
		async ({ browser, rangeCatalog }, use, testInfo) => {
			const baseURL = testInfo.project.use.baseURL as string;
			const { host } = rangeCatalog;
			const name = uniqueName("unstreamed", testInfo.workerIndex);
			const clip = padMp4(CLIP, PADDING + 3 + randomInt(1 << 16));
			host.addRepository(
				`gx/${name}`,
				{
					".doc-root.yaml": DOC_ROOT,
					".gitattributes": LFS_ATTRIBUTES,
					"cloned.md": article(CLONED.title, 1, "No video here"),
					"streamed.md": article("Streamed", 2, '<video path="./clip-lfs.mp4" />'),
				},
				{ "clip-lfs.mp4": clip },
			);
			await cloneIntoPortal(browser, baseURL, host, { group: "gx", name }, CLONED);
			await use({ host, name, clip });
			await removeFromPortal(browser, baseURL, name);
		},
		{ timeout: 120_000 },
	],

	// Someone who only reads: no session of the portal's admin, who cloned the catalogs.
	reader: async ({ browser }, use, testInfo) => {
		const context: BrowserContext = await browser.newContext({ baseURL: testInfo.project.use.baseURL });
		await use(await context.newPage());
		await context.close();
	},
});

/** The Play button of a video the portal reads only when asked; it shows once the portal has answered `getUrl`. */
const pressPlay = async (page: Page, file: string) => {
	const button = page.getByRole("figure", { name: file }).getByRole("button", { name: "Play", exact: true });
	await expect(button).toBeVisible();
	await button.click();
};

test.describe("Catalog video on a portal", () => {
	test("a video outside LFS plays from the portal's clone, and a seek asks it for a byte range", async ({
		reader,
		rangeCatalog,
	}) => {
		const served = recordRanges(reader, (url) => url.includes("/api/article/video/getFile"));
		await openArticle(reader, `/${rangeCatalog.name}/plain`, "Plain");

		const player = videoPlayer(reader, "clip-plain.mp4");
		const afterSeek = await seekAndPlay(player, served);

		expect(await sourceOf(player)).toContain("/api/article/video/getFile");
		expectAnsweredAsAsked(served);
		// Chromium stops reading after the metadata and asks anew for the seek.
		expect(
			afterSeek.some(({ asked, end }) => asked >= PADDING && end >= PADDING),
			"the bytes past the padding are asked for by a range and answered with it",
		).toBe(true);
	});

	test("a video plays from the Play of the portal's own player", async ({ reader, rangeCatalog }) => {
		await openArticle(reader, `/${rangeCatalog.name}/plain`, "Plain");
		const player = videoPlayer(reader, "clip-plain.mp4");
		await expectMetadata(player);
		expect(await player.evaluate((video: HTMLVideoElement) => video.controls)).toBe(false);

		await videoPlayerFrame(reader, "clip-plain.mp4")
			.getByRole("toolbar", { name: "Video controls", exact: true })
			.getByRole("button", { name: "Play", exact: true })
			.click();

		await expectPlaysPast(player, 0.5);
	});

	test("a video linked as a file downloads on the portal", async ({ reader, rangeCatalog }) => {
		// The portal's git pulls LFS only with the reader's source or AUTO_PULL_TOKEN.
		await setStorageViaApi(reader, gitSource(rangeCatalog.host), test.info().project.use.baseURL as string);
		await openArticle(reader, `/${rangeCatalog.name}/linked`, "Linked");

		for (const [name, file, clip] of [
			["The clip", "clip-plain.mp4", PLAIN_CLIP],
			["the one in LFS", "linked-lfs.mp4", LINKED_CLIP],
		] as const) {
			const downloading = reader.waitForEvent("download", { timeout: 30_000 });
			await reader.getByRole("button", { name, exact: true }).click();
			const download = await downloading;

			expect(download.suggestedFilename()).toBe(file);
			expect(readFileSync(await download.path()).equals(clip), `${name} downloads whole`).toBe(true);
		}
	});

	test("no reader has the portal pull an LFS video whole through article/resource/get", async ({
		reader,
		rangeCatalog,
	}) => {
		await openArticle(reader, `/${rangeCatalog.name}/plain`, "Plain");
		const player = videoPlayer(reader, "clip-plain.mp4");
		await expectMetadata(player);
		const resource = (await sourceOf(player))
			.replace("/api/article/video/getFile", "/api/article/resource/get")
			.replace("clip-plain.mp4", "kept-lfs.mp4");
		const askedBefore = rangeCatalog.host.requests.length;

		const response = await reader.request.get(resource);

		expect((await response.body()).length, `${response.status()} carries no byte of the video`).toBe(0);
		const lfsObject = `/lfs/${sha256(KEPT_CLIP)}`;
		const wholeReads = rangeCatalog.host.requests
			.slice(askedBefore)
			.filter(({ path, range }) => path === lfsObject && range === null);
		expect(wholeReads, "the git host is not asked for the whole object").toEqual([]);
	});

	test("an LFS video streams through a media ticket, a window of the git host's object at a time", async ({
		reader,
		unstreamedVideo,
	}) => {
		const { host, name, clip } = unstreamedVideo;
		const served = recordRanges(reader, (url) => STREAM_URL.test(url));
		const askedBefore = host.requests.length;
		await openArticle(reader, `/${name}/streamed`, "Streamed");

		const player = videoPlayer(reader, "clip-lfs.mp4");
		await seekAndPlay(player, served);

		expect(await sourceOf(player)).toMatch(STREAM_URL);
		// Only that each answer starts where it was asked: Chromium's cache joins ranges it holds into one response.
		expectAnsweredAsAsked(served);

		const lfsObject = `/lfs/${sha256(clip)}`;
		const windows = host.requests
			.slice(askedBefore)
			.filter(({ path }) => path === lfsObject)
			.map(({ range }) => {
				const [, start, end] = /^bytes=(\d+)-(\d+)$/.exec(range ?? "") ?? [];
				return { range, start: Number(start), end: Number(end) };
			});
		for (const { range, start, end } of windows)
			expect(end - start + 1, `the host is asked for ${range}, at most a window`).toBeLessThanOrEqual(WINDOW);
		expect(
			windows.some(({ end }) => end >= PADDING),
			"the bytes past the padding come from the host by a window of their own",
		).toBe(true);
	});

	test("an LFS video of a catalog fragment streams to the reader of the article that shows it", async ({
		reader,
		rangeCatalog,
	}) => {
		const served = recordRanges(reader, (url) => STREAM_URL.test(url));
		await openArticle(reader, `/${rangeCatalog.name}/host`, "Host");

		const player = videoPlayer(reader, "fragment-lfs.mp4");
		await seekAndPlay(player, served);

		expect(await sourceOf(player)).toMatch(STREAM_URL);
	});

	test("an LFS video whose host fails says it could not be prepared, and plays on Retry once the host is back", async ({
		reader,
		unstreamedVideo,
	}) => {
		const { host, name } = unstreamedVideo;
		const box = reader.getByRole("figure", { name: "clip-lfs.mp4" });
		host.failBatch(true);
		try {
			await openArticle(reader, `/${name}/streamed`, "Streamed");
			await expect(box.getByText("Could not prepare the video", { exact: true })).toBeVisible();
			await expect(videoPlayer(reader, "clip-lfs.mp4")).toHaveCount(0);
		} finally {
			host.failBatch(false);
		}

		await box.getByRole("button", { name: "Retry", exact: true }).click();

		const player = videoPlayer(reader, "clip-lfs.mp4");
		await expectMetadata(player);
		await expectPlaysPast(player, 0.3);
		expect(await sourceOf(player)).toMatch(STREAM_URL);
	});

	test("an LFS video on a host that ignores Range plays from the portal's own disk cache once the reader presses Play", async ({
		reader,
		wholeCatalog,
	}) => {
		await openArticle(reader, `/${wholeCatalog.name}/streamed`, "Streamed");

		await pressPlay(reader, "clip-lfs.mp4");

		const player = videoPlayer(reader, "clip-lfs.mp4");
		await expectMetadata(player);
		await expectPlaysPast(player, 0.3);
		await expect(reader.getByText("Could not prepare the video")).toBeHidden();
		expect(await sourceOf(player)).toMatch(STREAM_URL);
	});

	test("an LFS video of a format the module does not stream is pulled by the portal's git and read by ranges", async ({
		reader,
		rangeCatalog,
	}) => {
		// The portal's git pulls LFS only with the reader's source or AUTO_PULL_TOKEN.
		await setStorageViaApi(reader, gitSource(rangeCatalog.host), test.info().project.use.baseURL as string);
		const served = recordRanges(reader, (url) => url.includes("/api/article/video/getFile"));
		await openArticle(reader, `/${rangeCatalog.name}/pulled`, "Pulled");

		await pressPlay(reader, "clip-lfs.m4v");

		const player = videoPlayer(reader, "clip-lfs.m4v");
		await seekAndPlay(player, served);
		expect(await sourceOf(player)).toContain("/api/article/video/getFile");
		expect(served.length, "the player reads the file by ranges").toBeGreaterThan(0);
		expectAnsweredAsAsked(served);
	});
});

test.describe("Catalog video on a Bun portal that caches objects of a host without Range", () => {
	test("plays from the disk cache and answers a range with exactly its bytes", async ({
		browser,
		reader,
		wholeCatalog,
	}, testInfo) => {
		test.skip(testInfo.project.name !== "docportal", "the Bun portal is built and run in the docportal project");
		const cacheDir = mkdtempSync(join(tmpdir(), "gx-e2e-media-cache-"));
		// The ports after the project's own are this test's, one for each worker.
		const port = Number(new URL(testInfo.project.use.baseURL as string).port) + 1 + testInfo.parallelIndex;
		const portal = await startDocportal(port, { MEDIA_CACHE_DIR: cacheDir });
		try {
			await cloneIntoPortal(
				browser,
				portal.baseURL,
				wholeCatalog.host,
				{ group: "gx", name: wholeCatalog.name },
				STREAMED,
			);
			await openArticle(reader, `${portal.baseURL}/${wholeCatalog.name}/streamed`, "Streamed");
			await pressPlay(reader, "clip-lfs.mp4");

			const player = videoPlayer(reader, "clip-lfs.mp4");
			await seekAndPlay(player, []);
			const src = await sourceOf(player);
			expect(src).toMatch(STREAM_URL);

			const range = await reader.request.get(src, { headers: { Range: "bytes=1000-1999" } });
			expect(range.status()).toBe(206);
			expect(range.headers()["content-range"]).toBe(`bytes 1000-1999/${LFS_CLIP.length}`);
			const body = await range.body();
			expect(body.length, "the body is the range, not a byte more").toBe(1000);
			expect(body.equals(LFS_CLIP.subarray(1000, 2000))).toBe(true);
		} finally {
			await portal.stop();
			rmSync(cacheDir, { recursive: true, force: true });
		}
	});
});
