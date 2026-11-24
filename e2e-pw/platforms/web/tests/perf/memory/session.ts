import { type Browser, type BrowserContext, expect, type Page } from "@playwright/test";
import { gotoWhenReady } from "@utils/navigation";
import type CatalogPage from "@web/pom/catalog.page";
import { ArticleEditorPom } from "@web/pom/editor.pom";
import { buildCatalog, type CatalogProfile, catalogName, serveCatalog } from "./catalog";
import { MemoryProbe } from "./probe";
import type { TypingStats } from "./report";

const TYPED_TEXT = "The quick brown fox jumps over the lazy dog while memory is being measured. ".repeat(4);

/** The flags the web fixtures set before every test: no desktop handoff, no print dialog. */
export const prepareStorage = async (page: Page) => {
	await page.evaluate(() => {
		window.localStorage.setItem("NO_DESKTOP", "1");
		window.localStorage.setItem("NO_PRINT", "1");
	});
};

export const waitForApp = (page: Page) => page.waitForFunction(() => Boolean(window.app && window.debug), null);

/** Writes the generated tree into the context's OPFS from a throwaway page, then closes that page. */
export const seed = async (context: BrowserContext, profile: CatalogProfile) => {
	const catalog = buildCatalog(profile);
	const server = await serveCatalog(catalog);
	const page = await context.newPage();

	try {
		await gotoWhenReady(page, "/");
		await waitForApp(page);
		await prepareStorage(page);
		await page.evaluate(
			async ({ url, name, files }) => {
				const intoPath = window.debug.intoPath;
				const fp = (await window.app!).wm.current().getFileProvider();
				const dirs = new Set<string>([name]);
				for (const file of files) {
					const parts = `${name}/${file}`.split("/");
					for (let i = 2; i < parts.length; i++) dirs.add(parts.slice(0, i).join("/"));
				}
				for (const dir of [...dirs].sort((a, b) => a.length - b.length))
					await fp.mkdir(intoPath(dir)).catch(() => {});

				const queue = [...files];
				const writeNext = async (): Promise<void> => {
					const file = queue.shift();
					if (!file) return;
					const res = await fetch(`${url}/${encodeURIComponent(file).replaceAll("%2F", "/")}`);
					if (!res.ok) throw new Error(`seed: ${file} answered ${res.status}`);
					await fp.write(
						intoPath(`${name}/${file}`),
						new Uint8Array(await res.arrayBuffer()) as unknown as Buffer,
					);
					await writeNext();
				};
				await Promise.all(Array.from({ length: 8 }, writeNext));
			},
			{ url: server.url, name: catalogName(profile), files: catalog.files },
		);
	} finally {
		await page.close();
		await server.close();
	}

	return catalog;
};

export const openFreshPage = async (browser: Browser, context: BrowserContext) => {
	const page = await context.newPage();
	const probe = await MemoryProbe.attach(browser, page);
	return { page, probe };
};

export const articleUrl = (profile: CatalogProfile, path: string) => `/-/-/-/-/${catalogName(profile)}/${path}`;

export const openArticle = async (catalogPage: CatalogPage, profile: CatalogProfile, path: string, title: string) => {
	await catalogPage.navigate(articleUrl(profile, path));
	await expect(new ArticleEditorPom(catalogPage).title).toHaveText(title);
};

export const openCatalogFromHome = async (page: Page, profile: CatalogProfile) => {
	const card = page.getByRole("button", { name: catalogName(profile) });
	await expect(card).toBeVisible();
	await card.click();
	await expect(page).not.toHaveURL((url) => url.pathname === "/");
};

/**
 * Types into the open article like a person does and reads how long each input event took.
 *
 * The Event Timing API records only events that took 16 ms or more, so the count is the number of
 * keystrokes that cost at least a frame — the stutter a user feels.
 */
export const typeAndTime = async (page: Page, editor: ArticleEditorPom): Promise<TypingStats> => {
	await page.evaluate(() => {
		const durations: number[] = [];
		(window as unknown as { memoryEventDurations: number[] }).memoryEventDurations = durations;
		new PerformanceObserver((list) => {
			for (const entry of list.getEntries()) durations.push(entry.duration);
		}).observe({ type: "event", durationThreshold: 16 } as PerformanceObserverInit);
	});

	await editor.focusAtEnd();
	const start = Date.now();
	await editor.type(TYPED_TEXT);
	const ms = Date.now() - start;
	await editor.forceSave();

	const durations = (
		await page.evaluate(() => (window as unknown as { memoryEventDurations: number[] }).memoryEventDurations)
	).sort((a, b) => a - b);
	return {
		chars: TYPED_TEXT.length,
		ms,
		events: durations.length,
		p95: durations.length ? Math.round(durations[Math.floor(durations.length * 0.95)]) : 0,
		max: durations.length ? Math.round(durations.at(-1)!) : 0,
	};
};
