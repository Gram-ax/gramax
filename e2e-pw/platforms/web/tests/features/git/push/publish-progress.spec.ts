import { type CDPSession, expect, type Page } from "@playwright/test";
import { GIT_CALL, GIT_PUBLISH } from "@utils/budgets";
import { commitToRemote, getProject, nextTempRepoName, readRemoteFile } from "@utils/gitlab";
import { getSourceDataFromEnv, getTestRepoInfoFromEnv } from "@utils/source";
import { env } from "@utils/utils";
import { gitTest as test } from "@web/fixtures/git.fixture";
import type CatalogPage from "@web/pom/catalog.page";
import { ArticleEditorPom } from "@web/pom/editor.pom";
import type { GitPom } from "@web/pom/git.pom";
import { holdRequest } from "@web/utils/holdRequest";
import { hookCatalogPage } from "@web/utils/hookPages";
import { ARTICLE, ARTICLE_TEXT, catalogFiles, prepareLinkedCatalog, remoteCatalogUrl } from "../catalog-setup";

type ButtonSample = {
	phase: string;
	stage: string;
	sent: number;
	total: number;
	/** `null` while the button spins a loader instead of a bar. */
	value: number | null;
	transfer: string;
};
type ReportedPush = { data: { phase: string; sentBytes: number; totalBytes: number } };

declare global {
	interface Window {
		buttonSamples?: { samples: ButtonSample[]; stop: () => void };
	}
}

test.use({ isolated: false });
test.describe.configure({ mode: "serial" });

const EDITED_TEXT = "Edited before publishing";
const RETRIED_TEXT = "Edited before the retried publish";
const ELSEWHERE = "---\ntitle: Elsewhere\n---\n\nFrom elsewhere\n";

/** The transfer stages take 10–90 % of the button by the share of the push sent; the stages around them hold fixed points. */
const transferPercentOf = (sentBytes: number, totalBytes: number) => 10 + Math.round(80 * (sentBytes / totalBytes));

/** The publish button with its fill and text layers: its phase has no role to tell it. */
const publishAction = (git: GitPom) => git.publishTab.getByTestId("publish-action");
const progressBar = (git: GitPom) => git.publishTab.getByRole("progressbar", { name: "Publishing" });
const cancelButton = (git: GitPom) => git.publishTab.getByRole("button", { name: "Cancel publishing" });
const loadingButton = (git: GitPom) => git.publishTab.getByRole("button", { name: "Publishing…", exact: true });
/** The progress takes the place of the loader only once a publish has gone on for five seconds. */
const PROGRESS_SHOWS = 5000 + 3000;
const tooltip = (page: Page) => page.getByRole("tooltip");

/** The button tells the speed alone; the volume and the time left are in its tooltip. */
const SPEED = /^[\d.]+ (B|KB|MB|GB)\/s$/;

// Two layers paint the same text in two colours over the fill; the first one is the one read out.
const shownText = (git: GitPom, text: string | RegExp) => publishAction(git).getByText(text, { exact: true }).first();

const projectOf = (catalogName: string) => getProject(`${getTestRepoInfoFromEnv().tempGroup}/${catalogName}`);

const isPushAdvertisement = (url: URL) =>
	url.pathname.endsWith("/info/refs") && url.searchParams.get("service") === "git-receive-pack";

/**
 * The request that carries the pack. The web transport sends it only once libgit2 has written the whole
 * pack (`em_http_write` buffers, `em_http_read` sends) — so a push whose upload is held stands at the
 * upload stage, whatever the network does.
 */
const isUpload = (url: URL) => url.pathname.endsWith("/git-receive-pack");

const publishOperationId = (page: Page, catalogName: string): Promise<string | undefined> =>
	page.evaluate(async (name) => {
		const app = await window.app!;
		// `catalogSubject` of the app: a spec cannot import its runtime code.
		return app.operations.find("publish", JSON.stringify([app.wm.current().path(), name]))?.id;
	}, catalogName);

/** GitLab refuses every push to the branch with «pre-receive hook declined», whoever pushes. */
const forbidPushes = async (catalogName: string, branch: string): Promise<void> => {
	const { id } = await projectOf(catalogName);
	const branches = `https://${env("GX_E2E_GIT_HOST")}/api/v4/projects/${id}/protected_branches`;
	const headers = { "PRIVATE-TOKEN": env("GX_E2E_GIT_TOKEN") };

	const unprotected = await fetch(`${branches}/${encodeURIComponent(branch)}`, { method: "DELETE", headers });
	expect([204, 404], "the standing protection of the branch is removed").toContain(unprotected.status);

	const query = new URLSearchParams({ name: branch, push_access_level: "0", merge_access_level: "0" });
	const forbidden = await fetch(`${branches}?${query}`, { method: "POST", headers });
	expect(forbidden.status, "the branch is protected against every push").toBe(201);
};

const LFS_ATTRIBUTES = "*.bin filter=lfs diff=lfs merge=lfs -text\n";
// The upload lasts about 16 s under the throttle and still ends where the link itself is that slow: a storage
// that waits a minute for a request body drops it.
const FILE_BYTES = 256 * 1024;
const UPLOAD_BYTES_PER_SECOND = 16 * 1024;

/** Writes random bytes into the catalog, so nothing compresses them, and tells their LFS object. */
const writeRandomFile = (page: Page, path: string, size: number): Promise<{ oid: string; size: number }> =>
	page.evaluate(
		async ({ path, size }) => {
			const bytes = new Uint8Array(size);
			for (let offset = 0; offset < size; offset += 65536) {
				crypto.getRandomValues(bytes.subarray(offset, Math.min(offset + 65536, size)));
			}
			const { wm } = await window.app!;
			await wm
				.current()
				.getFileProvider()
				.write(window.debug.intoPath(path), bytes as unknown as Buffer);
			const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
			return { oid: Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join(""), size };
		},
		{ path, size },
	);

/**
 * Every phase, percent and transfer line of the publish button from now on, as they change, with the push event
 * the registry held then. The record runs inside the page, where a value cannot slip between two looks of the
 * spec; there are no locators there, so it finds the button by its test id.
 */
const recordPublishButton = (page: Page, catalogName: string): Promise<void> =>
	page.evaluate(async (name) => {
		const app = await window.app!;
		const subject = JSON.stringify([app.wm.current().path(), name]);
		const samples: ButtonSample[] = [];
		const look = () => {
			const action = document.querySelector('[data-floating-panel-id="publish"] [data-testid="publish-action"]');
			if (!action) return;
			const reported = app.operations.find("publish", subject)?.progress as ReportedPush | null;
			const bar = action.querySelector('[role="progressbar"]');
			const sample = {
				phase: action.getAttribute("data-phase") ?? "",
				stage: reported?.data.phase ?? "",
				sent: reported?.data.sentBytes ?? 0,
				total: reported?.data.totalBytes ?? 0,
				value: bar ? Number(bar.getAttribute("aria-valuenow")) : null,
				transfer: action.querySelector('[data-testid="publish-copy-transfer"]')?.textContent ?? "",
			};
			const last = samples.at(-1);
			if (!last || (Object.keys(sample) as (keyof ButtonSample)[]).some((key) => last[key] !== sample[key]))
				samples.push(sample);
		};
		look();
		const observer = new MutationObserver(look);
		observer.observe(document.body, { attributes: true, characterData: true, childList: true, subtree: true });
		window.buttonSamples = { samples, stop: () => observer.disconnect() };
	}, catalogName);

const recordedPublishButton = async (page: Page): Promise<ButtonSample[]> => {
	const samples = await page.evaluate(() => {
		window.buttonSamples!.stop();
		return window.buttonSamples!.samples;
	});
	test.info().annotations.push({ type: "publish-button", description: JSON.stringify(samples) });
	return samples;
};

/** The push event the registry holds for the catalog: what the panel and the navigation button read. */
const reportedPush = (page: Page, catalogName: string): Promise<ReportedPush["data"] | null> =>
	page.evaluate(async (name) => {
		const app = await window.app!;
		const subject = JSON.stringify([app.wm.current().path(), name]);
		return (app.operations.find("publish", subject)?.progress as ReportedPush | null)?.data ?? null;
	}, catalogName);

const phasesOf = (samples: ButtonSample[]): string[] =>
	samples.map(({ phase }) => phase).filter((phase, index, phases) => phase !== phases[index - 1]);

/** The percent of a going publish only grows, whatever its stages and attempts report. */
const assertNeverGoesBack = (samples: ButtonSample[]): void => {
	const values = samples
		.filter(({ phase }) => phase === "publishing")
		.flatMap(({ value }) => (value === null ? [] : [value]));
	expect(values.length, "the button told a percent while publishing").toBeGreaterThan(0);
	expect(values, "the percent never goes back").toEqual([...values].sort((a, b) => a - b));
};

/**
 * Slows down every upload of the page the way DevTools throttling does, and the uploads of its workers.
 * Throttling the page reaches its own workers but not the workers they start, and the wasm runs git in
 * such ones (its pthreads): every worker is attached on its own, through the chain of sessions above it.
 * Undone by the function it returns.
 */
const throttleUploads = async (page: Page, bytesPerSecond: number): Promise<() => Promise<void>> => {
	const cdp: CDPSession = await page.context().newCDPSession(page);
	const conditions = (uploadThroughput: number) => ({
		offline: false,
		latency: 0,
		downloadThroughput: -1,
		uploadThroughput,
	});
	const workers: string[][] = [];
	let messageId = 0;

	const sendThrough = (chain: string[], method: string, params: object) => {
		let message = JSON.stringify({ id: ++messageId, method, params });
		for (const sessionId of chain.slice(1).reverse()) {
			message = JSON.stringify({
				id: ++messageId,
				method: "Target.sendMessageToTarget",
				params: { sessionId, message },
			});
		}
		return cdp.send("Target.sendMessageToTarget", { sessionId: chain[0], message });
	};
	const throttle = async (chain: string[]) => {
		workers.push(chain);
		await sendThrough(chain, "Network.enable", {});
		await sendThrough(chain, "Network.emulateNetworkConditions", conditions(bytesPerSecond));
		await sendThrough(chain, "Target.setAutoAttach", {
			autoAttach: true,
			waitForDebuggerOnStart: false,
			flatten: false,
		});
	};
	// A thread that ends while it is being attached takes its session with it, and needs no throttle.
	const throttleWhileAlive = (chain: string[]) => void throttle(chain).catch(() => undefined);
	const hear = (chain: string[], raw: string) => {
		const { method, params } = JSON.parse(raw);
		if (method === "Target.attachedToTarget") throttleWhileAlive([...chain, params.sessionId]);
		if (method === "Target.receivedMessageFromTarget") hear([...chain, params.sessionId], params.message);
	};
	cdp.on("Target.attachedToTarget", ({ sessionId }) => throttleWhileAlive([sessionId]));
	cdp.on("Target.receivedMessageFromTarget", ({ sessionId, message }) => hear([sessionId], message));

	await cdp.send("Network.enable");
	await cdp.send("Network.emulateNetworkConditions", conditions(bytesPerSecond));
	await cdp.send("Target.setAutoAttach", { autoAttach: true, waitForDebuggerOnStart: false, flatten: false });
	await expect
		.poll(() => workers.length, { message: "the wasm worker and its threads are throttled" })
		.toBeGreaterThan(1);

	test.info().annotations.push({ type: "throttled-workers", description: String(workers.length) });

	return async () => {
		await Promise.allSettled(
			workers.map((chain) => sendThrough(chain, "Network.emulateNetworkConditions", conditions(-1))),
		);
		await cdp.send("Network.emulateNetworkConditions", conditions(-1));
		await cdp.detach();
	};
};

/** Whether the storage holds the LFS object, asked the way git-lfs asks before a download. */
const isLfsObjectStored = async (catalogName: string, { oid, size }: { oid: string; size: number }) => {
	const { host, tempGroup } = getTestRepoInfoFromEnv();
	const { userName, token } = getSourceDataFromEnv();
	const auth = Buffer.from(`${userName}:${token}`).toString("base64");
	const response = await fetch(`https://${host}/${tempGroup}/${catalogName}.git/info/lfs/objects/batch`, {
		method: "POST",
		headers: {
			Accept: "application/vnd.git-lfs+json",
			"Content-Type": "application/vnd.git-lfs+json",
			Authorization: `Basic ${auth}`,
		},
		body: JSON.stringify({ operation: "download", transfers: ["basic"], objects: [{ oid, size }] }),
	});
	expect(response.status, "the LFS batch API answers").toBe(200);
	const { objects } = (await response.json()) as { objects: { actions?: { download?: unknown } }[] };
	return !!objects[0]?.actions?.download;
};

/** A file of random bytes, so nothing compresses it, linked from the article: the panel lists articles with their links. */
const addLinkedFile = async (catalogPage: CatalogPage, page: Page, catalog: string, file: string) => {
	const object = await writeRandomFile(page, `${catalog}/${file}`, FILE_BYTES);
	// `setMarkdown` writes behind the command layer; the edit through the editor after it tells the git index.
	const editor = new ArticleEditorPom(catalogPage);
	await editor.setMarkdown(`${ARTICLE_TEXT}\n\n[${file}](./${file})\n\n${ARTICLE_TEXT}`);
	await editor.rewrite(`Links ${file}`);
	return object;
};

/** Publishes with throttled uploads and tells every state the publish button showed on the way. */
const publishThrottled = async (
	page: Page,
	git: GitPom,
	catalog: string,
	whileGoing: () => Promise<void> = async () => undefined,
) => {
	await git.openPublish();
	await expect(git.publishButton).toBeEnabled({ timeout: GIT_CALL });
	await recordPublishButton(page, catalog);
	const unthrottle = await throttleUploads(page, UPLOAD_BYTES_PER_SECOND);
	let samples: ButtonSample[] = [];
	try {
		await git.publishButton.click();
		await whileGoing();
		await expect(git.publishTab).toBeHidden({ timeout: GIT_PUBLISH });
	} finally {
		await unthrottle();
		samples = await recordedPublishButton(page);
	}
	await expect(git.publishTrigger).toHaveAttribute("aria-busy", "false");
	return samples;
};

/**
 * During `stage` the push reports its sent part growing inside the file, and the button reaches the share of
 * each report before the next one comes.
 */
const assertGrowsInside = (samples: ButtonSample[], stage: string): void => {
	const going = samples.filter((sample) => sample.phase === "publishing" && sample.stage === stage);
	expect(
		going.some(({ transfer }) => SPEED.test(transfer) && Number.parseFloat(transfer) > 0),
		`the button shows a measured speed during the real ${stage} transfer`,
	).toBe(true);
	const told = going.map(({ sent, total }) => `${sent}/${total}`).join(" | ");
	for (const { total } of going)
		expect(total, `the total of "${stage}" holds the file`).toBeGreaterThanOrEqual(FILE_BYTES);

	const sent = going.map((sample) => sample.sent);
	const inside = new Set(
		going.filter((sample) => sample.sent > 0 && sample.sent < sample.total).map((sample) => sample.sent),
	);
	expect(inside.size, `the push reports its sent part growing inside the file: ${told}`).toBeGreaterThanOrEqual(3);
	expect(sent, "the sent part only grows").toEqual([...sent].sort((a, b) => a - b));

	for (const reported of new Set(sent)) {
		const values = going
			.filter((sample) => sample.sent === reported)
			.flatMap(({ value }) => (value === null ? [] : [value]));
		// Told while the button still spun its loader: there was no percent on it yet.
		if (!values.length) continue;
		const shown = Math.max(...values);
		const share = transferPercentOf(reported, going.find((sample) => sample.sent === reported)!.total);
		expect(shown, `the button reaches ${share} % for ${reported} bytes sent: ${told}`).toBeGreaterThanOrEqual(
			share,
		);
	}

	assertNeverGoesBack(samples);
	expect(phasesOf(samples), "the button goes from idle through publishing to published").toEqual([
		"idle",
		"publishing",
		"completed",
	]);
};

let catalogName: string;

test.describe("publish progress in the publish button", () => {
	test.beforeAll(async ({ sharedPage, basePage, startUrl }, testInfo) => {
		const catalogPage = await hookCatalogPage({ sharedPage, basePage, startUrl }, testInfo);
		catalogName = nextTempRepoName(testInfo.workerIndex);
		await prepareLinkedCatalog(catalogPage, sharedPage, { name: catalogName });

		const git = catalogPage.git();
		await git.assertNothingToPublish();
		await git.closePublish();

		await new ArticleEditorPom(catalogPage).rewrite(EDITED_TEXT);
	});

	test("a real publish spins a loader first, then shows its progress in the button and its stage and volume on the navigation button", async ({
		catalogPage,
		sharedPage,
	}) => {
		await catalogPage.goto(remoteCatalogUrl(catalogName));
		const git = catalogPage.git();
		await git.openPublish();
		await expect(git.publishButton).toBeEnabled({ timeout: GIT_CALL });
		await recordPublishButton(sharedPage, catalogName);

		const upload = await holdRequest(sharedPage, isUpload);
		try {
			await git.publishButton.click();
			await expect(loadingButton(git)).toBeDisabled();
			await expect(cancelButton(git)).toHaveCount(0);
			await expect.poll(upload.isHeld, { timeout: GIT_PUBLISH }).toBe(true);
			await expect(git.publishTrigger).toHaveAttribute("aria-busy", "true");

			await expect(publishAction(git)).toHaveAttribute("data-phase", "publishing");
			await expect(progressBar(git)).toBeVisible({ timeout: PROGRESS_SHOWS });
			await expect(git.publishButton).toHaveAccessibleName("Publishing");
			await expect(git.publishButton).toBeDisabled();
			await expect(progressBar(git)).toHaveAttribute("aria-valuenow", /^\d+$/);
			// The held request has not sent any bytes, so there is no measured speed yet.
			await expect(shownText(git, SPEED)).toHaveCount(0);
			await expect(cancelButton(git)).toBeEnabled();

			// The web pack goes out in one request: libgit2 has counted all its objects before a byte of it leaves.
			await git.publishTrigger.hover();
			await expect(tooltip(sharedPage)).toHaveText(/^Sending changes\s[\d.]+ (B|KB|MB) \/ [\d.]+ (B|KB|MB)/);
		} finally {
			await upload.release();
		}

		await expect(git.publishTab).toBeHidden({ timeout: GIT_PUBLISH });
		await expect(git.publishTrigger).toHaveAttribute("aria-busy", "false");
		const samples = await recordedPublishButton(sharedPage);
		expect(phasesOf(samples), "the button goes from idle through publishing to published").toEqual([
			"idle",
			"publishing",
			"completed",
		]);
		assertNeverGoesBack(samples);
		await git.assertNothingToPublish();

		const { id } = await projectOf(catalogName);
		expect(await readRemoteFile(id, `${ARTICLE}.md`), "the remote holds the published text").toContain(EDITED_TEXT);
	});

	test("the retry after a rejected push is another operation of the same publish, which the button tells as one", async ({
		catalogPage,
		sharedPage,
	}) => {
		await catalogPage.goto(remoteCatalogUrl(catalogName));
		await new ArticleEditorPom(catalogPage).rewrite(RETRIED_TEXT);
		const git = catalogPage.git();
		await git.openPublish();
		await expect(git.publishButton).toBeEnabled({ timeout: GIT_CALL });
		const { id: projectId } = await projectOf(catalogName);
		await recordPublishButton(sharedPage, catalogName);

		const advertisement = await holdRequest(sharedPage, isPushAdvertisement);
		const upload = await holdRequest(sharedPage, isUpload);
		try {
			await git.publishButton.click();
			await expect.poll(advertisement.isHeld, { timeout: GIT_PUBLISH }).toBe(true);
			await expect(loadingButton(git)).toBeDisabled();
			const rejected = await publishOperationId(sharedPage, catalogName);

			// The remote moves on while the push still reads its refs: the push is refused as outdated.
			const elsewhere = { action: "create" as const, filePath: "elsewhere.md", content: ELSEWHERE };
			await commitToRemote(projectId, [elsewhere], "e2e: a commit from elsewhere");
			await advertisement.release();

			await expect.poll(upload.isHeld, { timeout: GIT_PUBLISH }).toBe(true);
			await expect(progressBar(git)).toBeVisible({ timeout: PROGRESS_SHOWS });
			await expect(git.publishButton).toHaveAccessibleName("Publishing");
			await expect(shownText(git, SPEED)).toHaveCount(0);
			const retried = await publishOperationId(sharedPage, catalogName);

			expect(rejected, "the rejected push was an operation").toBeTruthy();
			expect(retried, "the retry is an operation").toBeTruthy();
			expect(retried, "the retry is not the rejected operation").not.toBe(rejected);
		} finally {
			await advertisement.release();
			await upload.release();
		}

		await expect(git.publishTab).toBeHidden({ timeout: GIT_PUBLISH });
		const samples = await recordedPublishButton(sharedPage);
		expect(phasesOf(samples), "the button stays publishing through the retry").toEqual([
			"idle",
			"publishing",
			"completed",
		]);
		assertNeverGoesBack(samples);
		expect(await readRemoteFile(projectId, `${ARTICLE}.md`), "the remote holds the retried text").toContain(
			RETRIED_TEXT,
		);
	});

	test("a real publish without LFS shows the pack upload growing", async ({ catalogPage, sharedPage }) => {
		test.setTimeout(4 * GIT_CALL);
		await catalogPage.goto(remoteCatalogUrl(catalogName));
		await addLinkedFile(catalogPage, sharedPage, catalogName, "pack.dat");

		const samples = await publishThrottled(sharedPage, catalogPage.git(), catalogName);

		assertGrowsInside(samples, "uploading");
	});

	test("a real publish of an LFS file shows the progress growing inside the file", async ({
		catalogPage,
		sharedPage,
		tempRepoName,
	}) => {
		test.setTimeout(4 * GIT_CALL);
		const lfsCatalog = tempRepoName;
		await prepareLinkedCatalog(catalogPage, sharedPage, {
			name: lfsCatalog,
			files: catalogFiles(lfsCatalog, { ".gitattributes": LFS_ATTRIBUTES }),
		});
		const object = await addLinkedFile(catalogPage, sharedPage, lfsCatalog, "upload.bin");
		const git = catalogPage.git();

		const samples = await publishThrottled(sharedPage, git, lfsCatalog, async () => {
			// The navigation button gets its tooltip with the first event: hovered before it, it shows none.
			await expect
				.poll(async () => (await reportedPush(sharedPage, lfsCatalog))?.phase, { timeout: GIT_PUBLISH })
				.toBe("lfs");
			await git.publishTrigger.hover();
			await expect(tooltip(sharedPage)).toHaveText(/^Uploading LFS files\sSent 0 of 1 LFS objects, /, {
				timeout: GIT_PUBLISH,
			});

			// The file's row is folded under its article out of advanced mode, and its size still counts.
			await expect(progressBar(git)).toBeVisible({ timeout: PROGRESS_SHOWS });
			await sharedPage.keyboard.press("Escape");
			await expect(tooltip(sharedPage)).toBeHidden();
			await git.publishTab.getByTestId("publish-hint-area").hover();
			await expect(tooltip(sharedPage)).toHaveText(/ of 256(\.\d+)? KB/, { timeout: GIT_PUBLISH });
		});

		assertGrowsInside(samples, "lfs");
		const { id } = await projectOf(lfsCatalog);
		const pointer = await readRemoteFile(id, "upload.bin");
		expect(pointer, "the remote holds the pointer of the file").toContain(`oid sha256:${object.oid}`);
		expect(pointer).toContain(`size ${object.size}`);
		expect(await isLfsObjectStored(lfsCatalog, object), "the LFS storage holds the file").toBe(true);
	});

	test("a publish cancelled while it uploads an LFS file shows the cancellation, goes back to idle and leaves the remote as it was", async ({
		catalogPage,
		sharedPage,
		tempRepoName,
	}) => {
		test.setTimeout(4 * GIT_CALL);
		await prepareLinkedCatalog(catalogPage, sharedPage, {
			name: tempRepoName,
			files: catalogFiles(tempRepoName, { ".gitattributes": LFS_ATTRIBUTES }),
		});
		await addLinkedFile(catalogPage, sharedPage, tempRepoName, "cancelled.bin");
		const git = catalogPage.git();
		await git.openPublish();
		await expect(git.publishButton).toBeEnabled({ timeout: GIT_CALL });
		await expect(cancelButton(git)).toHaveCount(0);
		const { id: projectId } = await projectOf(tempRepoName);

		// The pack goes out past the point a cancel can stop it; an LFS upload stops at the next chunk.
		const unthrottle = await throttleUploads(sharedPage, UPLOAD_BYTES_PER_SECOND);
		try {
			await git.publishButton.click();
			await expect(cancelButton(git)).toBeVisible({ timeout: GIT_PUBLISH });
			await cancelButton(git).click();
			await expect(cancelButton(git), "a cancel asked for is not offered again").toHaveCount(0);
			await expect(publishAction(git)).toHaveAttribute("data-phase", "cancelled", { timeout: GIT_PUBLISH });
		} finally {
			await unthrottle();
		}

		await expect(git.publishButton).toHaveAccessibleName("Publishing cancelled");
		await expect(shownText(git, "Changes were not published")).toBeVisible();
		await expect(publishAction(git)).toHaveAttribute("data-phase", "idle", { timeout: GIT_CALL });
		await expect(git.publishButton).toHaveAccessibleName("Publish");
		await expect(progressBar(git)).toHaveCount(0);

		expect(await readRemoteFile(projectId, `${ARTICLE}.md`), "the remote keeps its text").not.toContain(
			"cancelled.bin",
		);
	});

	test("a publish the storage declines ends with the error window and the button back to idle", async ({
		catalogPage,
		sharedPage,
	}) => {
		await forbidPushes(catalogName, "master");
		await catalogPage.goto(remoteCatalogUrl(catalogName));
		await new ArticleEditorPom(catalogPage).rewrite("Edited before the declined publish");
		const git = catalogPage.git();
		await git.openPublish();
		await expect(git.publishButton).toBeEnabled({ timeout: GIT_CALL });

		await git.publishButton.click();

		const errorWindow = sharedPage.getByRole("dialog", { name: "Publishing rejected by the storage" });
		await expect(errorWindow).toBeVisible({ timeout: GIT_PUBLISH });
		// The modal window hides the rest of the page from the accessibility tree.
		await errorWindow.getByRole("button", { name: "Close", exact: true }).click();
		await expect(errorWindow).toBeHidden();

		await expect(publishAction(git)).toHaveAttribute("data-phase", "idle");
		await expect(git.publishButton).toHaveAccessibleName("Publish");
		await expect(progressBar(git)).toHaveCount(0);
		await expect(cancelButton(git)).toHaveCount(0);
	});
});
