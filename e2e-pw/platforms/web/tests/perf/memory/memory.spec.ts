import { expect, test } from "@playwright/test";
import { gotoWhenReady } from "@utils/navigation";
import { env } from "@utils/utils";
import CatalogPage from "@web/pom/catalog.page";
import { ArticleEditorPom } from "@web/pom/editor.pom";
import { HomePage } from "@web/pom/home.page";
import { articlePath, LONG_ARTICLE, PROFILES, SEARCH_WORD } from "./catalog";
import type { MemorySnapshot } from "./probe";
import { attachReport, type ProfileReport, profileMarkdown, snapshotTable, type TypingStats } from "./report";
import { openArticle, openCatalogFromHome, openFreshPage, seed, typeAndTime } from "./session";

/**
 * How much memory Gramax web holds at each step of an ordinary session, by catalog size.
 *
 * A number and not a verdict: the spec fails only when a step cannot be done, never on a figure.
 * The figures go to `report/memory/*.md` and to the test's attachments. Started by hand
 * (`bun run web:memory`), never in the MR pipeline: a shared runner's memory says nothing of ours.
 *
 * Every profile gets a fresh browser context and a fresh page after seeding, because the wasm
 * module's memory only ever grows — a catalog measured after another inherits the other's peak.
 */

const profiles = (env.optional("GX_E2E_MEMORY_PROFILES") ?? "s,m,l,heavy")
	.split(",")
	.map((name) => PROFILES[name.trim()])
	.filter(Boolean);

const LEAK_PROFILE = PROFILES[env.optional("GX_E2E_MEMORY_LEAK_PROFILE") ?? "m"];
const LEAK_CYCLES = Number(env.optional("GX_E2E_MEMORY_CYCLES") ?? 50);
const LEAK_SAMPLE_EVERY = 10;
const NAVIGATED_ARTICLES = 30;

const MB = 1024 * 1024;

test.describe("memory of a web session", () => {
	test.describe.configure({ timeout: Number(env.optional("GX_E2E_MEMORY_TIMEOUT") ?? 900_000) });

	for (const profile of profiles) {
		test(`steps of a session on catalog ${profile.name}`, async ({ browser, baseURL }, testInfo) => {
			const context = await browser.newContext({ locale: "en-US", baseURL });
			const snapshots: MemorySnapshot[] = [];
			const typing: Record<string, TypingStats> = {};

			try {
				const catalog = await seed(context, profile);
				const { page, probe } = await openFreshPage(browser, context);
				const catalogPage = new CatalogPage(page, baseURL!);
				const home = new HomePage(page, baseURL!);
				const editor = new ArticleEditorPom(catalogPage);
				const snap = async (step: string, detailed = false) =>
					snapshots.push(await probe.snapshot(step, { detailed }));

				await test.step("boot on home", async () => {
					await gotoWhenReady(page, "/");
					await home.waitForLoad();
					await home.topBar.assertVisible();
					await snap("boot-home");
				});

				await test.step("open catalog", async () => {
					await openCatalogFromHome(page, profile);
					await catalogPage.waitForLoad();
					await expect(editor.body).toBeVisible();
					await snap("open-catalog", true);
				});

				await test.step("navigate articles", async () => {
					const step = Math.max(1, Math.floor(profile.articles / NAVIGATED_ARTICLES));
					for (let n = 1; n <= profile.articles; n += step)
						await openArticle(catalogPage, profile, articlePath(n), `Article ${n}`);
					await snap(`navigate-${Math.ceil(profile.articles / step)}`);
				});

				await test.step("search", async () => {
					const search = catalogPage.search();
					await search.open();
					await search.query(SEARCH_WORD);
					await expect(search.fragmentResult(SEARCH_WORD).first()).toBeVisible({ timeout: 120_000 });
					await snap("search", true);
					await page.keyboard.press("Escape");
					await expect(search.modal).toBeHidden();
				});

				await test.step("edit and type", async () => {
					await openArticle(catalogPage, profile, articlePath(1), "Article 1");
					typing.article = await typeAndTime(page, editor);
					await snap("type-article");

					await openArticle(catalogPage, profile, LONG_ARTICLE, "Long article");
					typing.longArticle = await typeAndTime(page, editor);
					await snap("type-long-article");
				});

				await test.step("back to home", async () => {
					await catalogPage.navigate("/");
					await home.topBar.assertVisible();
					await snap("home", true);
				});

				const report: ProfileReport = {
					profile: profile.name,
					files: catalog.files.length,
					catalogMB: Math.round(catalog.bytes / MB),
					snapshots,
					typing,
				};
				await attachReport(testInfo, `steps-${profile.name}`, profileMarkdown(report), report);
				await probe.detach();
			} finally {
				if (snapshots.length)
					await testInfo.attach("partial", { body: snapshotTable(snapshots), contentType: "text/markdown" });
				await context.close();
			}
		});
	}

	/**
	 * Leak or just a lot: the same open-close cycle repeated, memory read after a forced collection.
	 *
	 * A cycle that leaves nothing behind returns to the same retained heap and DOM count every time,
	 * whatever its peak; a leak shows as a slope. The slope starts at the second sample: the first
	 * cycles also load code and fill first-use caches, which is growth that stops.
	 */
	test(`open and close an article ${LEAK_CYCLES} times on catalog ${LEAK_PROFILE.name}`, async ({
		browser,
		baseURL,
	}, testInfo) => {
		const profile = LEAK_PROFILE;
		const context = await browser.newContext({ locale: "en-US", baseURL });
		const samples: MemorySnapshot[] = [];

		try {
			await seed(context, profile);
			const { page, probe } = await openFreshPage(browser, context);
			const catalogPage = new CatalogPage(page, baseURL!);
			const home = new HomePage(page, baseURL!);

			await gotoWhenReady(page, "/");
			await home.waitForLoad();
			await openCatalogFromHome(page, profile);
			await catalogPage.waitForLoad();

			const cycle = async (i: number) => {
				// A different article each cycle, so whatever is kept per article shows as growth.
				const n = 1 + ((i * 7) % profile.articles);
				await openArticle(catalogPage, profile, articlePath(n), `Article ${n}`);
				await catalogPage.navigate("/");
				await home.topBar.assertVisible();
			};

			await cycle(0);
			samples.push(await probe.snapshot("cycle-1", { detailed: true }));
			for (let i = 1; i <= LEAK_CYCLES; i++) {
				await cycle(i);
				if (i % LEAK_SAMPLE_EVERY === 0)
					samples.push(await probe.snapshot(`cycle-${i + 1}`, { detailed: i === LEAK_CYCLES }));
			}

			const first = samples[1];
			const last = samples.at(-1)!;
			const cycles = LEAK_CYCLES - LEAK_SAMPLE_EVERY;
			const perCycle = (a: number, b: number) => Math.round(((b - a) / cycles) * 1000) / 1000;
			const slope = {
				pageHeapRetainedMBPerCycle: perCycle(first.pageHeapRetainedMB, last.pageHeapRetainedMB),
				uasmMBPerCycle: perCycle(first.uasmMB ?? 0, last.uasmMB ?? 0),
				rendererMBPerCycle: perCycle(first.rendererMB, last.rendererMB),
				domNodesPerCycle: perCycle(first.domNodes, last.domNodes),
				listenersPerCycle: perCycle(first.jsEventListeners, last.jsEventListeners),
				wasmMBPerCycle: perCycle(first.wasmMemoryMB ?? 0, last.wasmMemoryMB ?? 0),
			};

			const markdown = [
				`## Leak cycle on catalog ${profile.name}: ${LEAK_CYCLES} × (open article, back to home)`,
				"",
				snapshotTable(samples),
				"",
				"### Growth per cycle",
				"",
				"```json",
				JSON.stringify(slope, null, 2),
				"```",
				"",
			].join("\n");
			await attachReport(testInfo, `leak-${profile.name}`, markdown, { samples, slope });
			await probe.detach();
		} finally {
			await context.close();
		}
	});
});
