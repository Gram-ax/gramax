/**
 * The web editor streams a catalog's LFS video through its git-proxy, the open-source one in
 * `services/target/git-proxy`: it asks `/-/media/ticket` and plays `/-/media/v/<ticket>` by byte ranges. A proxy that
 * cannot stream the object — its host ignores `Range`, or the proxy predates the media route — leaves the editor
 * reading the file whole after Play, through the same proxy's git routes.
 *
 * Each worker starts the proxy from this checkout on the port after the web app's and points the editor at it the way
 * Settings → Services → Git Proxy does; the catalogs come from local git hosts (`mockGitHost.ts`).
 */
import { randomInt } from "node:crypto";
import { fileURLToPath } from "node:url";
import { expect, type Page } from "@playwright/test";
import type BaseSharedPage from "@shared-pom/page";
import { evaluateOnApp } from "@utils/app";
import { CATALOG_OPEN } from "@utils/budgets";
import { gotoWhenReady } from "@utils/navigation";
import { startServer } from "@utils/server";
import { expectAnsweredAsAsked, expectMetadata, expectPlaysPast, recordRanges, sourceOf } from "@utils/videoPlayer";
import { CLIP, PADDING, STREAM_URL, seekAndPlay } from "@utils/videoStream/clip";
import { gitSource, type MockGitHost, startMockGitHost } from "@utils/videoStream/mockGitHost";
import { padMp4 } from "@utils/videoStream/paddedMp4";
import { catalogTest } from "@web/fixtures/catalog.fixture";
import { ClonePom } from "@web/pom/clone.pom";
import { VideoBlockPom } from "@web/pom/video-block.pom";
import { setStorage } from "@web/utils";

const GIT_PROXY = fileURLToPath(new URL("../../../../../services/target/git-proxy", import.meta.url));
const VIDEO = "clip-lfs.mp4";
const GROUP = "gx";

type Workers = {
	/** The git-proxy's address. */
	gitProxy: string;
	rangeHost: MockGitHost;
	/** A host that answers every download whole. */
	wholeHost: MockGitHost;
};

type Tests = {
	/** The editor's git — clones, LFS and video tickets — goes through `gitProxy` for the test. */
	proxiedEditor: BaseSharedPage;
};

const setGitProxy = (page: Page, endpoint: string | null) =>
	evaluateOnApp(
		page,
		async (endpoint) => {
			const app = await window.app!;
			const ctx = await app.contextFactory.fromWeb({ language: "en" });
			const commands = await window.debug.commands();
			await commands.updateSetting.do({
				ctx,
				level: "app",
				settings: { "services.git-proxy.endpoint": endpoint },
			});
		},
		endpoint,
	);

const test = catalogTest.extend<Tests, Workers>({
	gitProxy: [
		// biome-ignore lint/correctness/noEmptyPattern: Playwright requires the object-destructuring form even with no fixtures used
		async ({}, use, workerInfo) => {
			const web = new URL(workerInfo.project.use.baseURL as string);
			const port = Number(web.port) + 1 + workerInfo.parallelIndex;
			const url = `http://127.0.0.1:${port}`;
			const proxy = await startServer({
				name: "the git-proxy",
				command: ["bun", "run", "src/index.ts"],
				cwd: GIT_PROXY,
				env: { ...process.env, PORT: String(port), ALLOWED_GRAMAX_URLS: web.origin },
				// A request that is not git is answered 400: the proxy is up.
				ready: { url: `${url}/`, status: 400 },
			});
			await use(url);
			await proxy.stop();
		},
		{ scope: "worker", timeout: 90_000 },
	],

	rangeHost: [
		// biome-ignore lint/correctness/noEmptyPattern: Playwright requires the object-destructuring form even with no fixtures used
		async ({}, use) => {
			const host = await startMockGitHost();
			await use(host);
			await host.close();
		},
		{ scope: "worker" },
	],

	wholeHost: [
		// biome-ignore lint/correctness/noEmptyPattern: Playwright requires the object-destructuring form even with no fixtures used
		async ({}, use) => {
			const host = await startMockGitHost({ ignoresRange: true });
			await use(host);
			await host.close();
		},
		{ scope: "worker" },
	],

	proxiedEditor: async ({ basePage, gitProxy, reset: _ }, use) => {
		const sharedPage = basePage.raw;
		await setGitProxy(sharedPage, gitProxy);
		await use(basePage);
		await setGitProxy(sharedPage, null);
	},
});

/**
 * Clones a catalog of `host` whose only article shows an LFS video, as the clone dialog does on the web — without
 * pulling LFS objects — and opens it. The clip is an object nobody has streamed yet.
 */
const openClonedVideo = async (basePage: BaseSharedPage, host: MockGitHost) => {
	const page = basePage.raw;
	const name = `video-proxy-${randomInt(1 << 30).toString(36)}`;
	const clip = padMp4(CLIP, PADDING + randomInt(1 << 16));
	host.addRepository(
		`${GROUP}/${name}`,
		{
			".doc-root.yaml": `title: ${name}\nsyntax: xml\n`,
			".gitattributes": "*-lfs.mp4 filter=lfs diff=lfs merge=lfs -text\n",
			"video.md": `---\ntitle: Video\n---\n\n<video path="./${VIDEO}" />\n`,
		},
		{ [VIDEO]: clip },
	);
	const source = gitSource(host);
	await setStorage(page, source);
	await page.evaluate(
		async ({ name, data }) => {
			const app = await window.app!;
			const ctx = await app.contextFactory.fromWeb({ language: "en" });
			const commands = await window.debug.commands();
			await commands.storage.startClone.do({ ctx, path: window.debug.intoPath(name), data, skipLfsPull: true });
		},
		{ name, data: { name, group: GROUP, url: `http://${host.domain}/${GROUP}/${name}.git`, source } },
	);
	// The page's git worker runs the clone, so the page is not left before the clone is done.
	await expect
		.poll(
			() =>
				page.evaluate(async (name) => {
					const app = await window.app!;
					const catalog = await app.wm.current().getContextlessCatalog(name);
					return !!catalog && !catalog.props.isCloning;
				}, name),
			{ message: "the clone is done", timeout: CATALOG_OPEN },
		)
		.toBe(true);
	await gotoWhenReady(page, "/");
	await new ClonePom(basePage).openCatalog(name);
};

const ticketAnswer = (page: Page, gitProxy: string) =>
	page.waitForResponse(
		(response) => response.url() === `${gitProxy}/-/media/ticket` && response.request().method() === "POST",
		{ timeout: CATALOG_OPEN },
	);

test.describe("Catalog LFS video in the web editor behind a git-proxy", () => {
	test("streams through a media ticket of the proxy, and a seek asks it for a later range", async ({
		proxiedEditor,
		gitProxy,
		rangeHost,
	}) => {
		const page = proxiedEditor.raw;
		const served = recordRanges(page, (url) => url.startsWith(gitProxy) && STREAM_URL.test(url));
		const ticket = ticketAnswer(page, gitProxy);
		const batchesBefore = rangeHost.requests.length;
		await openClonedVideo(proxiedEditor, rangeHost);

		const answered = await ticket;
		expect(answered.status(), "the proxy issues a ticket").toBe(200);
		const username = answered.request().headers()["x-git-username"];
		expect(username).toBe(gitSource(rangeHost).gitServerUsername);

		const player = new VideoBlockPom(page).player(VIDEO);
		const afterSeek = await seekAndPlay(player, served);

		expect(await sourceOf(player)).toMatch(new RegExp(`^${gitProxy}/-/media/v/`));
		expectAnsweredAsAsked(served);
		expect(
			afterSeek.some(({ asked, end }) => asked >= PADDING && end >= PADDING),
			"the bytes past the padding are asked for by a range and answered with it",
		).toBe(true);
		const batchLogins = rangeHost.requests
			.slice(batchesBefore)
			.filter(({ path }) => path.endsWith("/info/lfs/objects/batch"))
			.map(({ login }) => login);
		expect(batchLogins, "the proxy asks the host's batch as the user the editor named").toContain(username);
	});

	test("reads the video whole after Play when its host ignores Range", async ({
		proxiedEditor,
		gitProxy,
		wholeHost,
	}) => {
		const page = proxiedEditor.raw;
		const ticket = ticketAnswer(page, gitProxy);
		await openClonedVideo(proxiedEditor, wholeHost);
		expect((await ticket).status(), "the proxy cannot stream from a host without Range").toBe(501);

		await expectPlaysWholeAfterPlay(page);
	});

	test("reads the video whole after Play when the proxy has no media route", async ({
		proxiedEditor,
		gitProxy,
		rangeHost,
	}) => {
		const page = proxiedEditor.raw;
		const route = `${gitProxy}/-/media/ticket`;
		// What a git-proxy built before the media route answers a ticket request.
		await page.route(route, (request) => request.fulfill({ status: 400, body: "not a valid git request" }));
		try {
			await openClonedVideo(proxiedEditor, rangeHost);
			await expectPlaysWholeAfterPlay(page);
		} finally {
			await page.unroute(route);
		}
	});
});

const expectPlaysWholeAfterPlay = async (page: Page) => {
	const video = new VideoBlockPom(page);
	await video.box(VIDEO).getByRole("button", { name: "Play", exact: true }).click();

	const player = video.player(VIDEO);
	await expectMetadata(player);
	await expectPlaysPast(player, 0.3);
	expect(await sourceOf(player)).toMatch(/^blob:/);
};
