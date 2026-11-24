import { expect, type Locator, type Page as PlaywrightPage } from "@playwright/test";
import { evaluateOnApp } from "@utils/app";
import { gotoWhenReady } from "@utils/navigation";
import type { FileTree } from "@web/utils";
import { fileURLToPath } from "url";

export type { PlaywrightPage };

const DEFAULT_LOAD_TIMEOUT = 60_000;
/** What a loading page shows; the publish button always carries a progressbar (hidden while idle), it is not a loader. */
export const LOADERS = `[data-qa="loader"], [aria-label='app-loader'], [role="progressbar"]:not([data-testid="publish-action"] *)`;
/** Клон test-catalog: ~20 c на пак в 51.7 МБ плюс ~22 c на checkout в WASM/OPFS. */
export const CLONE_LOAD_TIMEOUT = 150_000;

export default class BaseSharedPage {
	constructor(
		protected _page: PlaywrightPage,
		private _baseUrl: string,
	) {}

	get raw() {
		return this._page;
	}

	/** See {@link evaluateOnApp} — the method form, for code that already holds a page object. */
	async evaluateOnApp<Arg, R>(
		fn: (arg: Arg) => R | Promise<R>,
		arg: Arg,
		options?: { timeout?: number },
	): Promise<R> {
		return evaluateOnApp(this._page, fn, arg, options);
	}

	/** Ждёт сам адрес — переход после клика происходит не мгновенно. Схема и хост в сравнение не входят. */
	async assertUrl(url: string) {
		await expect(this._page).toHaveURL((current) => current.pathname + current.search + current.hash === url);
	}

	get modal(): Locator {
		return this._page.getByTestId("modal");
	}

	get page() {
		return this._page;
	}

	get url(): string {
		return this._page.url().replace(/^https?:\/\/[a-z0-9:.-]+/, "");
	}

	/**
	 * Возвращается, когда приложение готово, а не когда пришёл документ. Раньше ожидание
	 * добавлялось только для повторного перехода на тот же адрес, а при смене адреса — нет,
	 * и каждая спека дописывала барьер руками. Теперь готовность обеспечивает сама навигация:
	 * `gotoWhenReady` ретраит запрос к серверу, `waitForLoad` ждёт отрисовку и уход лоадеров.
	 */
	async goto(path: string) {
		await this.page.evaluate(async () => await window.debug?.clearGxLock());
		const url = this._baseUrl + path;
		if (this.page.url() !== url) await gotoWhenReady(this._page, url);
		await this.waitForLoad();
		return this;
	}

	/**
	 * Загрузка приложения по тому, что видно на экране, а не по служебному атрибуту.
	 *
	 * Порядок здесь и есть весь смысл. Сначала приложение вообще что-то нарисовало в свой корень:
	 * до монтирования лоадеров на странице тоже нет, поэтому проверка «их ноль» в одиночку
	 * проходит мгновенно — ровно так барьер и возвращался сразу после goto, из-за чего вместо
	 * него годами держали sleep. Потом — что ни одного лоадера не осталось; лоадер это то же
	 * самое, что видит юзер, и ждать его исчезновения честнее, чем ждать флага занятости.
	 *
	 * Корень разный по платформам: web, cli и docportal монтируются в `#root`
	 * (apps/docportal/server/ssr/ssr.tsx). У docportal разметка приходит
	 * с сервера уже заполненной, и первая проверка там выполняется сразу — это верно по существу,
	 * содержимое действительно на месте.
	 *
	 * `timeout` — бюджет на всю операцию, а не пауза. Поднимать его нужно там, где операция
	 * заведомо длиннее минуты (клон каталога), иначе барьер истечёт раньше её конца.
	 */
	async waitForLoad(timeout = DEFAULT_LOAD_TIMEOUT) {
		const deadline = Date.now() + timeout;

		// biome-ignore lint/plugin: the app root has no role or accessible name, it is the mount point itself
		const appRoot = this.page.locator("#root").first();
		// biome-ignore lint/plugin: the first child of the mount point, there is nothing to name
		await expect(appRoot.locator("> *").first()).toBeAttached({ timeout });

		// The publish button always carries a progressbar (hidden while idle); it is not a loader.
		// biome-ignore lint/plugin: loaders are spinners without a name; they are exactly what is waited out
		const loaders = this.page.locator(LOADERS);
		await expect(loaders).toHaveCount(0, { timeout: Math.max(0, deadline - Date.now()) });
	}

	async waitForUrl(url: string) {
		await this.page.waitForURL(this._baseUrl + url);
	}

	async navigate(path: string) {
		await this._page.evaluate((p) => {
			if (!window.navigateTo) throw new Error("Application navigation is not initialized");
			window.navigateTo(p);
		}, path);
		await this.waitForLoad();
	}

	async assertNoModal() {
		await expect(this.modal).not.toBeVisible();
	}

	async copyFileToClipboard(localPath: string | URL) {
		const { readFile } = await import("fs/promises");
		const filePath = localPath instanceof URL ? fileURLToPath(localPath) : localPath;
		const buffer = await readFile(filePath);
		const bytes = [...new Uint8Array(buffer)];
		await this._page.evaluate(async (bytes) => {
			const blob = new Blob([new Uint8Array(bytes)], { type: "image/png" });
			const item = new ClipboardItem({ [blob.type]: blob });
			await navigator.clipboard.write([item]);
		}, bytes);
	}

	async createFileTree(page: PlaywrightPage, tree: FileTree, basePath: string = ""): Promise<void> {
		await evaluateOnApp(
			page,
			async ({ tree, basePath }: { tree: FileTree; basePath: string }) => {
				const intoPath = window.debug.intoPath;
				const { wm } = await window.app!;
				const fp = wm.current().getFileProvider();

				const processNode = async (node: FileTree | string | number[], currentPath: string) => {
					if (typeof node === "string") {
						const path = intoPath(currentPath);
						const encoder = new TextEncoder();
						await fp.write(path, encoder.encode(node) as unknown as Buffer);
						return;
					}

					if (Array.isArray(node)) {
						const path = intoPath(currentPath);
						await fp.write(path, new Uint8Array(node) as unknown as Buffer);
						return;
					}

					if (typeof node === "object" && node !== null) {
						const path = intoPath(currentPath);
						await fp.mkdir(path).catch(() => {});

						for (const [name, value] of Object.entries(node)) {
							const nextPath = currentPath ? `${currentPath}/${name}` : name;
							await processNode(value, nextPath);
						}
						return;
					}

					throw new Error(`Invalid node type at path: ${currentPath}`);
				};

				await processNode(tree, basePath);
			},
			{ tree, basePath },
		);
	}

	async fileExists(page: PlaywrightPage, path: string): Promise<boolean> {
		return evaluateOnApp(
			page,
			async (path: string) => {
				const { wm } = await window.app!;
				return wm.current().getFileProvider().exists(window.debug.intoPath(path));
			},
			path,
		);
	}

	/** Past Gramax and its trash, as another program would. */
	async deleteFile(page: PlaywrightPage, path: string): Promise<void> {
		await evaluateOnApp(
			page,
			async (path: string) => {
				const { wm } = await window.app!;
				await wm.current().getFileProvider().delete(window.debug.intoPath(path));
			},
			path,
		);
	}

	async assertFileTree(page: PlaywrightPage, tree: FileTree, basePath: string = "") {
		await evaluateOnApp(
			page,
			async ({ tree, basePath }: { tree: FileTree; basePath: string }) => {
				const intoPath = window.debug.intoPath;
				const { wm } = await window.app!;
				const fp = wm.current().getFileProvider();

				const processNode = async (node: FileTree | string | number[], currentPath: string) => {
					if (typeof node === "string") {
						const path = intoPath(currentPath);
						const content = await fp.read(path);
						if (content !== node) throw new Error(`Content of ${path} is not equal to ${node}`);
						return;
					}

					if (typeof node === "object" && node !== null) {
						for (const [name, value] of Object.entries(node)) {
							const nextPath = currentPath ? `${currentPath}/${name}` : name;
							await processNode(value, nextPath);
						}
						return;
					}

					throw new Error(`Invalid node type at path: ${currentPath}`);
				};

				await processNode(tree, basePath);
			},
			{ tree, basePath },
		);
	}
}
