import type { ModulithSearcher } from "@gramax/core/extensions/serach/modulith/ModulithSearcher";
import { type CDPSession, expect, type Page, type Worker } from "@playwright/test";
import { toolsTest as test } from "../../fixtures/workspaceTools.fixture";
import type { ToolsPanelPom } from "../../pom/workspaceTools.pom";
import { ToolsPickerPom } from "../../pom/workspaceTools.pom";
import { syncCatalog, writeLocalCatalog } from "../../utils/toolsApp";
import { writeToolsFiles } from "../../utils/toolsRepo";

const fragment = (index: number) => `usage-fragment-${index}`;
const template = (index: number) => `usage-template-${index}`;
const markdown = (title: string, body = "", props = "") => `---\ntitle: ${title}\n${props}---\n\n${body}\n`;
const reference = (index: number, explicit = true) =>
	`<fragment id="${fragment(index)}"${explicit ? ' type="workspace"' : ""} />`;

test.beforeAll(async () => {
	const files: Record<string, string> = {};
	for (let index = 0; index < 6; index++) {
		files[`fragments/${fragment(index)}.md`] = markdown(
			`Usage fragment ${index}`,
			index === 1 ? reference(0, false) : `Usage body ${index}`,
		);
		files[`templates/${template(index)}.md`] = markdown(
			`Usage template ${index}`,
			index === 5 ? "" : reference(index, false),
		);
	}
	await writeToolsFiles(files, "e2e: material usage acceptance sources");
});

const menu = (page: Page) => page.getByRole("menu", { name: "View usage", exact: true });
const closeMenu = async (page: Page) => {
	await menu(page).press("ArrowLeft");
	await expect(menu(page)).toBeHidden();
	await page.keyboard.press("Escape");
	await expect(page.getByRole("menuitem", { name: "View usage", exact: true })).toBeHidden();
};
const openUsage = async (page: Page, panel: ToolsPanelPom, title: string) => {
	await panel.search.fill(title);
	await expect(panel.panel.getByRole("button", { name: title, exact: true })).toBeVisible();
	await panel.panel.getByRole("button", { name: "Actions", exact: true }).press("Enter");
	await page.getByRole("menuitem", { name: "View usage", exact: true }).press("ArrowRight");
	await expect(menu(page)).toBeVisible();
	return menu(page);
};

const observeUsageRequests = async (page: Page) => {
	await page.evaluate(async () => {
		const command = (await window.debug.commands()).elements.fragment.getMaterialUsages;
		const execute = command.do.bind(command);
		Reflect.set(window, "usageMenuQueryCount", 0);
		command.do = (args) => {
			if (args.request.coverage.type === "workspace")
				Reflect.set(window, "usageMenuQueryCount", Reflect.get(window, "usageMenuQueryCount") + 1);
			return execute(args);
		};
	});
	return () => page.evaluate(() => Reflect.get(window, "usageMenuQueryCount") as number);
};

test("keeps local fragment usage links focused through repeated mouse traversal", async ({
	sharedPage,
	openArticle,
	openFragmentsPicker,
	editor,
}) => {
	await openArticle("host", { second: '<fragment id="cat-support" />' });
	for (let opening = 0; opening < 2; opening++) {
		const before = await editor.markdown();
		const picker = await openFragmentsPicker();
		const fragment = picker.catalogGroupItem("Support contacts");
		await fragment.hover();
		await fragment.getByRole("button", { name: "Actions", exact: true }).click();
		await sharedPage.getByRole("menuitem", { name: "View usage", exact: true }).hover();
		const usages = menu(sharedPage);
		const second = usages.getByRole("menuitem", { name: "Second", exact: true });
		await expect(second).toBeVisible();
		await second.hover();
		const box = await second.boundingBox();
		if (!box) throw new Error("The visible usage link has no pointer target");
		await sharedPage.mouse.move(box.x + box.width * 0.75, box.y + box.height / 2, { steps: 5 });
		await expect(second).toBeFocused();
		await expect(usages).toBeVisible();
		expect(await editor.markdown()).toBe(before);
		await second.click();
		await expect(sharedPage).toHaveURL(/\/second(?:\?|$)/);
		await expect(picker.menu).toBeHidden();
		const body = editor.body.getByText("Support contacts of the catalog", { exact: true });
		await expect(body).toBeVisible();
		await expect
			.poll(() => body.evaluate((node) => Boolean(node.closest('[data-material-usage-highlight="true"]'))))
			.toBe(true);
		expect((await editor.markdown()).match(/<fragment\b/g)).toHaveLength(1);
	}
});

test("keeps the saved insertion-menu property editor closed after returning Home", async ({
	sharedPage,
	openArticle,
	editor,
}) => {
	await openArticle("host");
	await editor.focusAtEnd();
	await editor.clickToolbar("semiBlocks");
	await sharedPage.getByRole("menuitem", { name: "Variable", exact: true }).hover();
	await sharedPage.getByRole("menuitem", { name: "Add property", exact: true }).click();
	const propertyEditor = sharedPage.getByRole("dialog", { name: "New property", exact: true });
	await propertyEditor.getByPlaceholder("Enter a name").fill("Home regression property");
	await propertyEditor.getByRole("combobox").filter({ hasText: "Select a type" }).click();
	await sharedPage.getByRole("option", { name: "Text", exact: true }).click();
	await propertyEditor.getByRole("button", { name: "Add", exact: true }).click();
	await expect(propertyEditor).toBeHidden();
	await editor.forceSave();
	await sharedPage.getByRole("button", { name: "Home", exact: true }).click();
	await expect(sharedPage).toHaveURL(new URL("/", sharedPage.url()).href);
	await expect(sharedPage.getByRole("region", { name: "Home", exact: true })).toBeVisible();
	await expect(propertyEditor).toBeHidden();
});

for (const kind of ["fragment", "template"] as const) {
	test(`continues ${kind} usage checks past unrelated missing references`, async ({
		sharedPage,
		openArticle,
		openFragmentsPicker,
		fragmentsPanel,
		templatesPanel,
		editor,
	}, testInfo) => {
		await openArticle("blank");
		const current = `usage-missing-${kind}`;
		const later = `usage-missing-${kind}-later`;
		const props = kind === "template" ? `template: ${template(0)}\n` : "";
		const body = kind === "fragment" ? reference(0) : "Template consumer body";
		try {
			await writeLocalCatalog(sharedPage, current, {
				".doc-root.yaml": "title: Consumers with missing references\nsyntax: xml\n",
				"broken.md": markdown(
					"Consumer with missing fragments",
					`<fragment id="missing-unrelated-before" type="workspace" />\n\n${body}\n\n<fragment id="missing-unrelated-after" type="workspace" />`,
					props,
				),
				"normal.md": markdown("Normal consumer", body, props),
			});
			await writeLocalCatalog(sharedPage, later, {
				".doc-root.yaml": "title: Later consumers\nsyntax: xml\n",
				"later.md": markdown("Later consumer", body, props),
			});
			await sharedPage.reload({ waitUntil: "domcontentloaded" });
			const requestCount = await observeUsageRequests(sharedPage);
			if (kind === "fragment") await (await openFragmentsPicker()).manage.click();
			else await (await ToolsPickerPom.openTemplates(sharedPage)).manage.click();
			const panel = kind === "fragment" ? fragmentsPanel : templatesPanel;
			await panel.switchTo("workspace");
			const usages = await openUsage(sharedPage, panel, `Usage ${kind} 0`);
			const currentGroup = usages.getByRole("group", { name: "Consumers with missing references", exact: true });
			await expect(
				currentGroup.getByRole("menuitem", { name: "Consumer with missing fragments", exact: true }),
			).toBeVisible();
			await expect(currentGroup.getByRole("menuitem", { name: "Normal consumer", exact: true })).toBeVisible();
			await expect(
				usages
					.getByRole("group", { name: "Later consumers", exact: true })
					.getByRole("menuitem", { name: "Later consumer", exact: true }),
			).toBeVisible();
			await expect(usages).toHaveAttribute("aria-busy", "false");
			await expect(usages.getByRole("group", { name: "Could not check", exact: true })).toHaveCount(0);
			expect(await requestCount()).toBe(1);
			await sharedPage.mouse.move(4, 4);
			await sharedPage.getByRole("menuitem", { name: "View usage", exact: true }).hover();
			await expect(usages).toHaveAttribute("aria-busy", "false");
			expect(await requestCount()).toBe(1);
			await usages.press("ArrowLeft");
			await expect(usages).toBeHidden();
			await sharedPage.getByRole("menuitem", { name: "View usage", exact: true }).hover();
			await expect(usages).toHaveAttribute("aria-busy", "false");
			await expect(usages.getByRole("status")).toHaveCount(0);
			expect(await requestCount()).toBe(1);
			await closeMenu(sharedPage);
			await openUsage(sharedPage, panel, `Usage ${kind} 0`);
			await expect(usages).toHaveAttribute("aria-busy", "false");
			await expect(usages.getByRole("status")).toHaveCount(0);
			expect(await requestCount()).toBe(2);
			await expect(sharedPage.getByRole("dialog")).toHaveCount(1);
			await sharedPage.evaluate(
				({ text, pathname }) => {
					const samples: object[] = [{ event: "armed", time: Date.now() }];
					let wasActive = false;
					const observer = new MutationObserver(() => {
						const style = document.getElementById("material-usage-highlight-style") as HTMLStyleElement;
						const selector = (style?.sheet?.cssRules[0] as CSSStyleRule)?.selectorText;
						const nodes = [
							...document.querySelectorAll('[data-material-usage-highlight="true"]'),
							...(selector ? document.querySelectorAll(selector) : []),
						];
						const selected = nodes.find(
							(node) =>
								location.pathname.endsWith(pathname) &&
								node.textContent?.includes(text) &&
								node.closest('[role="textbox"]') &&
								!node.closest('[aria-hidden="true"]') &&
								node.getClientRects().length > 0 &&
								getComputedStyle(node).visibility !== "hidden" &&
								document.visibilityState === "visible",
						);
						if (Boolean(selected) === wasActive) return;
						wasActive = Boolean(selected);
						samples.push({
							time: Date.now(),
							active: wasActive,
							text: selected?.textContent,
							selector,
							pathname: location.pathname,
						});
					});
					observer.observe(document.documentElement, {
						subtree: true,
						childList: true,
						attributes: true,
						attributeFilter: ["class", "data-material-usage-highlight"],
					});
					Reflect.set(window, "materialUsageHighlightProbe", { samples, observer });
				},
				{ text: kind === "fragment" ? "Usage body 0" : body, pathname: `/${current}/broken` },
			);
			await currentGroup.getByRole("menuitem", { name: "Consumer with missing fragments", exact: true }).click();
			await expect(sharedPage).toHaveURL(new RegExp(`/${current}/broken(?:\\?|$)`));
			await expect(usages).toBeHidden();
			const selectedBody = editor.body.getByText(kind === "fragment" ? "Usage body 0" : body, { exact: true });
			await expect(selectedBody).toBeVisible();
			await expect
				.poll(() =>
					sharedPage.evaluate(() =>
						Reflect.get(window, "materialUsageHighlightProbe").samples.some(
							(sample: { active?: boolean }) => sample.active,
						),
					),
				)
				.toBe(true);
			await expect(sharedPage.getByRole("dialog")).toHaveCount(1);
		} finally {
			const samples = await sharedPage.evaluate(() => {
				const probe = Reflect.get(window, "materialUsageHighlightProbe");
				probe?.observer.disconnect();
				return probe?.samples;
			});
			await testInfo.attach("usage-highlight-probe.json", {
				body: JSON.stringify(samples ?? []),
				contentType: "application/json",
			});
			await openArticle("blank");
			await sharedPage.evaluate(
				async (catalogs) => {
					const fp = (await window.app!).wm.current().getFileProvider();
					for (const catalog of catalogs) {
						const path = window.debug.intoPath(catalog);
						if (await fp.exists(path)) await fp.delete(path);
					}
				},
				[current, later],
			);
			await sharedPage.reload({ waitUntil: "domcontentloaded" });
		}
	});
}

test("resource lifecycle reuses twelve materials across six catalogs and two menu cycles", async ({
	sharedPage,
	toolsCatalog,
	openArticle,
	openFragmentsPicker,
	fragmentsPanel,
	templatesPanel,
	editor,
}, testInfo) => {
	test.slow();
	await syncCatalog(sharedPage, toolsCatalog);
	await openArticle("host");
	const catalogs = ["e2e-articles", "reader", "reviewer", "editor", "catalog-owner"];
	const files: Record<string, string> = {};
	for (const name of catalogs) {
		files[`${name}/.doc-root.yaml`] = `title: ${name}\nsyntax: xml\nlanguage: ru\nsupportedLanguages: [ru, en]\n`;
		files[`${name}/en/_index.md`] = markdown("English");
		for (let index = 0; index < 6; index++) {
			for (const language of ["", "en/"]) {
				const base = `${name}/${language}usage-resource-`;
				files[`${base}fragment-${index}.md`] = markdown(`Fragment consumer ${index}`, reference(index));
				files[`${base}template-${index}.md`] = markdown(
					`Template consumer ${index}`,
					"",
					`template: ${template(index)}\n`,
				);
			}
		}
	}
	files["e2e-articles/host.md"] = markdown("Host", "Resource scenario");
	const backup = await sharedPage.evaluate(
		async ({ catalogs, paths }) => {
			const workspace = (await window.app!).wm.current();
			for (const name of catalogs) await workspace.getContextlessCatalog(name);
			const fp = workspace.getFileProvider();
			const files: Record<string, string | null> = {};
			for (const path of paths) {
				const target = window.debug.intoPath(path);
				files[path] = (await fp.exists(target)) ? await fp.read(target) : null;
			}
			const createdDirectories: string[] = [];
			for (const name of catalogs) {
				const path = `${name}/en`;
				if (!(await fp.exists(window.debug.intoPath(path)))) createdDirectories.push(path);
			}
			return { files, createdDirectories };
		},
		{ catalogs, paths: Object.keys(files) },
	);
	let cdp: CDPSession | undefined;
	try {
		await sharedPage.evaluate(
			async ({ files, directories }) => {
				const fp = (await window.app!).wm.current().getFileProvider();
				for (const path of directories) await fp.mkdir(window.debug.intoPath(path));
				for (const [path, content] of Object.entries(files))
					await fp.write(window.debug.intoPath(path), content);
			},
			{ files, directories: backup.createdDirectories },
		);
		await sharedPage.reload({ waitUntil: "domcontentloaded" });
		await expect(editor.body.getByText("Resource scenario", { exact: true })).toBeVisible();
		const scenario = await sharedPage.evaluate(async () => {
			const app = await window.app!;
			const searcher = app.searcherManager.getSearcher() as ModulithSearcher;
			return searcher.withMeasurement(async (service) =>
				service.withMeasurement(async ({ sap, caches }) => {
					let parses = 0;
					let reads = 0;
					const create = sap.createSearchArticle;
					sap.createSearchArticle = function (...args) {
						parses++;
						return create.apply(this, args);
					};
					const storage = Reflect.get(caches, "_storage");
					const read = storage.read;
					storage.read = function (...args) {
						reads++;
						return read.apply(this, args);
					};
					Reflect.set(window, "usageResourceSnapshot", () => {
						const resident = [...Reflect.get(caches, "_loaded").values()];
						const entries = resident.flatMap((entry) => [...(entry.value?.entries().values() ?? [])]);
						return {
							parses,
							storageReads: reads,
							residentCatalogs: resident.length,
							entries: entries.length,
							payloadBytes: new TextEncoder().encode(JSON.stringify(entries)).length,
							readers: resident.reduce((sum, entry) => sum + entry.readers, 0),
							pendingSaves: resident.reduce((sum, entry) => sum + entry.saves.size, 0),
						};
					});
					Reflect.set(window, "restoreUsageResourceMeasurement", () => {
						sap.createSearchArticle = create;
						storage.read = read;
						Reflect.deleteProperty(window, "usageResourceSnapshot");
						Reflect.deleteProperty(window, "restoreUsageResourceMeasurement");
					});
					let articleCount = 0;
					let contentBytes = 0;
					for (const name of app.wm.current().getAllCatalogs().keys()) {
						const catalog = await app.wm.current().getContextlessCatalog(name);
						for (const article of catalog.getItems()) {
							articleCount++;
							contentBytes += new TextEncoder().encode(await article.getContent()).length;
						}
					}
					return { catalogs: app.wm.current().getAllCatalogs().size, articleCount, contentBytes };
				}),
			);
		});
		expect(scenario.catalogs).toBe(6);
		const measurementSession = await sharedPage.context().newCDPSession(sharedPage);
		cdp = measurementSession;
		const samples: object[] = [];
		const unavailableWorkers = new WeakMap<Worker, string>();
		const sample = async (stage: string) => {
			const counters = await sharedPage.evaluate(() => Reflect.get(window, "usageResourceSnapshot")());
			for (const counter of Object.values(counters)) {
				expect(Number.isSafeInteger(counter)).toBe(true);
				expect(counter).toBeGreaterThanOrEqual(0);
			}
			expect(counters.residentCatalogs).toBeLessThanOrEqual(8);
			expect(counters.readers).toBe(0);
			expect(counters.pendingSaves).toBe(0);
			const workers = await Promise.all(
				sharedPage.workers().map(async (worker) => {
					const unavailableReason = unavailableWorkers.get(worker);
					if (unavailableReason) return { url: worker.url(), heapUsedBytes: null, unavailableReason };
					let timer: ReturnType<typeof setTimeout>;
					const observation = await Promise.race([
						worker
							.evaluate(() => {
								const heap = Reflect.get(performance, "memory")?.usedJSHeapSize;
								return Number.isSafeInteger(heap) && heap >= 0 ? Number(heap) : null;
							})
							.then((heapUsedBytes) => ({
								heapUsedBytes,
								unavailableReason:
									heapUsedBytes === null
										? "performance.memory.usedJSHeapSize is unavailable in this worker."
										: null,
							}))
							.catch(() => ({
								heapUsedBytes: null,
								unavailableReason: "Worker closed during its heap probe.",
							})),
						new Promise<{ heapUsedBytes: null; unavailableReason: string }>((resolve) => {
							timer = setTimeout(
								() =>
									resolve({
										heapUsedBytes: null,
										unavailableReason:
											"Playwright Worker.evaluate did not expose a worker execution context within the 1000ms observation deadline.",
									}),
								1000,
							);
						}),
					]);
					clearTimeout(timer);
					if (observation.unavailableReason) unavailableWorkers.set(worker, observation.unavailableReason);
					return { url: worker.url(), ...observation };
				}),
			);
			const workerHeapAvailable = workers.length > 0 && workers.every((worker) => worker.heapUsedBytes !== null);
			samples.push({
				stage,
				measuredAt: new Date().toISOString(),
				counters,
				pageV8HeapBytes: await measurementSession.send("Runtime.getHeapUsage"),
				workers,
				workerHeapBytes: workerHeapAvailable
					? workers.reduce((sum, worker) => sum + worker.heapUsedBytes, 0)
					: null,
				workerHeapUnavailableReason: workerHeapAvailable
					? null
					: workers.length
						? "At least one dedicated worker heap is unavailable. Per-worker probes record the observed reason."
						: "Page.workers found no live dedicated workers for this page.",
			});
			return counters;
		};
		await sample("before");
		for (let cycle = 0; cycle < 2; cycle++) {
			if (cycle === 1)
				await sharedPage.evaluate(async () => {
					const app = await window.app!;
					const commands = await window.debug.commands();
					await commands.article.features.setContent.do({
						ctx: await app.contextFactory.fromWeb({ language: "en" }),
						catalogName: "e2e-articles",
						articlePath: window.debug.intoPath("e2e-articles/usage-resource-fragment-0.md"),
						content: "Saved consumer edit",
						rawMarkdown: false,
					});
				});
			for (const kind of ["fragment", "template"] as const) {
				if (kind === "fragment") await (await openFragmentsPicker()).manage.click();
				else await (await ToolsPickerPom.openTemplates(sharedPage)).manage.click();
				const panel = kind === "fragment" ? fragmentsPanel : templatesPanel;
				await panel.switchTo("workspace");
				for (let index = 0; index < 6; index++) {
					const title = `Usage ${kind} ${index}`;
					const expected: string[] = [];
					for (const name of catalogs)
						for (const language of ["", "en/"]) {
							const base = `${name}/${language}usage-resource-`;
							if (kind === "template") expected.push(`${base}template-${index}.md`);
							else {
								if (!(cycle === 1 && name === "e2e-articles" && language === "" && index === 0))
									expected.push(`${base}fragment-${index}.md`);
								if (index < 5) expected.push(`${base}template-${index}.md`);
								if (index === 0) expected.push(`${base}fragment-1.md`, `${base}template-1.md`);
							}
						}
					if (kind === "fragment" && index < 5)
						expected.push(`.workspace/tools/templates/${template(index)}.md`);
					if (kind === "fragment" && index === 0)
						expected.push(
							`.workspace/tools/fragments/${fragment(1)}.md`,
							`.workspace/tools/templates/${template(1)}.md`,
						);
					const check = async () => {
						const usages = await openUsage(sharedPage, panel, title);
						await expect(usages).toHaveAttribute("aria-busy", "false");
						await expect(usages.getByRole("status")).toHaveCount(0);
						const paths = await usages
							.getByRole("menuitem")
							.evaluateAll((nodes) =>
								nodes.map(
									(node) =>
										JSON.parse(
											new URL(node.getAttribute("href"), location.origin).searchParams.get(
												"materialUsage",
											),
										).consumer.articlePath,
								),
							);
						expect(paths.sort()).toEqual(expected.sort());
						await closeMenu(sharedPage);
					};
					await check();
					const first = await sample(`cycle-${cycle + 1}/${kind}-${index}/closed`);
					await check();
					const warm = await sample(`cycle-${cycle + 1}/${kind}-${index}/warm-closed`);
					expect(warm.parses).toBe(first.parses);
					expect(warm.storageReads).toBe(first.storageReads);
				}
				await panel.panel.getByRole("button", { name: "Close", exact: true }).click();
			}
		}
		await sample("after-cleanup");
		await testInfo.attach("usage-resource-observations", {
			contentType: "application/json",
			body: JSON.stringify(
				{
					sourceHead: process.env.GX_MATERIAL_USAGE_SOURCE_HEAD ?? null,
					buildIndexSha256: process.env.GX_MATERIAL_USAGE_BUILD_SHA ?? null,
					worktree: process.cwd(),
					browser: sharedPage.context().browser().version(),
					scenario: { ...scenario, selectedMaterials: 12, cycles: 2, languages: ["ru", "en"] },
					payload:
						"Complete shared search cache entries including search items, resources, fragmentErrors, materialChains and dependencies",
					samples,
				},
				null,
				2,
			),
		});
	} finally {
		await sharedPage.evaluate(() => Reflect.get(window, "restoreUsageResourceMeasurement")?.());
		await cdp?.detach();
		await sharedPage.evaluate(async ({ files, createdDirectories }) => {
			const fp = (await window.app!).wm.current().getFileProvider();
			for (const [path, content] of Object.entries(files)) {
				const target = window.debug.intoPath(path);
				if (content !== null) await fp.write(target, content);
				else if (await fp.exists(target)) await fp.delete(target);
			}
			for (const path of createdDirectories) {
				const target = window.debug.intoPath(path);
				if ((await fp.exists(target)) && !(await fp.readdir(target)).length) await fp.delete(target);
			}
		}, backup);
		await sharedPage.reload({ waitUntil: "domcontentloaded" });
	}
});

test("opens shared aliases and nested-owner consumers from both panels", async ({
	sharedPage,
	toolsCatalog,
	openArticle,
	openFragmentsPicker,
	fragmentsPanel,
	templatesPanel,
	editor,
}) => {
	await syncCatalog(sharedPage, toolsCatalog);
	await openArticle("host", { host: reference(0, false), second: reference(1), templated: "" });
	await writeLocalCatalog(sharedPage, "usage-language", {
		".doc-root.yaml":
			"title: Hidden languages\nsyntax: xml\nhidden: true\nlanguage: ru\nsupportedLanguages: [ru, en]\n",
		"root.md": markdown("Русский consumer", reference(0)),
		en: { "_index.md": markdown("English"), "english.md": markdown("English consumer", reference(0)) },
		"shadow.md": markdown("Local shadow consumer", reference(0, false)),
		".gramax": { fragments: { [`${fragment(0)}.md`]: markdown("Local shadow", "Local body") } },
	});
	await sharedPage.reload({ waitUntil: "domcontentloaded" });
	await expect(editor.body.getByText("Usage body 0", { exact: true })).toBeVisible();
	const picker = await openFragmentsPicker();
	await picker.manage.click();
	await fragmentsPanel.switchTo("workspace");
	const usages = await openUsage(sharedPage, fragmentsPanel, "Usage fragment 0");
	await expect(usages).toHaveAttribute("aria-busy", "false");
	if (await usages.getByRole("status").count()) {
		await expect(usages.getByRole("status")).toContainText("Some catalogs have not been checked");
		await closeMenu(sharedPage);
		await openUsage(sharedPage, fragmentsPanel, "Usage fragment 0");
	}
	await expect(usages).toHaveAttribute("aria-busy", "false");
	await expect(usages.getByRole("status")).toHaveCount(0);
	for (const title of ["Host", "Second", "Русский consumer", "English consumer"])
		await expect(usages.getByRole("menuitem", { name: new RegExp(title) })).toBeVisible();
	await expect(usages.getByRole("menuitem", { name: /Local shadow consumer/ })).toHaveCount(0);
	await expect(usages.getByText("RU", { exact: true }).first()).toBeVisible();
	await expect(usages.getByText("EN", { exact: true }).first()).toBeVisible();
	await usages.getByRole("menuitem", { name: "Host", exact: true }).press("Enter");
	const body = editor.body.getByText("Usage body 0", { exact: true });
	await expect
		.poll(() => body.evaluate((node) => Boolean(node.closest('[data-material-usage-highlight="true"]'))))
		.toBe(true);
	await openUsage(sharedPage, fragmentsPanel, "Usage fragment 0");
	await menu(sharedPage).getByRole("menuitem", { name: "Second", exact: true }).click();
	await expect(sharedPage).toHaveURL(/\/second(?:\?|$)/);
	await expect
		.poll(() => body.evaluate((node) => Boolean(node.closest('[data-material-usage-highlight="true"]'))))
		.toBe(true);
	await fragmentsPanel.panel.getByRole("button", { name: "Close", exact: true }).click();
	await openArticle("blank");
	const templates = await ToolsPickerPom.openTemplates(sharedPage);
	await templates.manage.click();
	await templatesPanel.switchTo("workspace");
	await openUsage(sharedPage, templatesPanel, "Instruction article");
	await expect(menu(sharedPage).getByRole("menuitem", { name: "Templated", exact: true })).toBeVisible();
	await menu(sharedPage).getByRole("menuitem", { name: "Templated", exact: true }).click();
	const templateBody = editor.body.getByText("Instruction template text", { exact: true });
	await expect(templateBody).toBeVisible();
	const templateHighlighted = () =>
		templateBody.evaluate((node) => {
			const style = document.getElementById("material-usage-highlight-style") as HTMLStyleElement;
			const selector = (style?.sheet?.cssRules[0] as CSSStyleRule)?.selectorText;
			return !!selector && node.matches(selector);
		});
	await expect.poll(templateHighlighted).toBe(true);
	await openUsage(sharedPage, templatesPanel, "Instruction article");
	await menu(sharedPage).getByRole("menuitem", { name: "Templated", exact: true }).click();
	await expect.poll(templateHighlighted).toBe(true);
	await expect.poll(templateHighlighted).toBe(false);
});

test("keeps progressive rows and focus through partial coverage and a fresh reopening", async ({
	sharedPage,
	openArticle,
	openFragmentsPicker,
	fragmentsPanel,
}, testInfo) => {
	await openArticle("host", { host: reference(0) });
	const requestCount = await observeUsageRequests(sharedPage);
	await sharedPage.evaluate(async () => {
		const command = (await window.debug.commands()).elements.fragment.getMaterialUsages;
		const execute = command.do.bind(command);
		let first = true;
		command.do = async (args) => {
			const result = await execute(args);
			if (args.request.coverage.type !== "workspace" || !first) return result;
			first = false;
			const iterator = async function* () {
				for await (const line of result.iterator) {
					const event = JSON.parse(line);
					if (event.type === "catalog" && event.items.some((item) => item.article.title === "Host")) {
						const proceed = new Promise<void>((resolve) =>
							Reflect.set(window, "finishUsagePortion", resolve),
						);
						yield line;
						await proceed;
						yield JSON.stringify({
							type: "partial",
							failedCatalogs: [
								{
									name: "unavailable",
									title: "Unavailable catalog",
									pathname: "/gitlab.test/gx/test/unavailable/master/-/",
									diagnostic: {
										reason: "content-unavailable",
										articles: [
											{
												title: "Unreadable article",
												pathname: "/gitlab.test/gx/test/unavailable/master/-/unreadable",
											},
										],
									},
								},
							],
						});
						return;
					}
					yield line;
				}
			};
			return { ...result, iterator: iterator() };
		};
	});
	await (await openFragmentsPicker()).manage.click();
	await fragmentsPanel.switchTo("workspace");
	const usages = await openUsage(sharedPage, fragmentsPanel, "Usage fragment 0");
	const row = usages.getByRole("menuitem", { name: "Host", exact: true });
	try {
		await expect(row).toBeVisible();
		await expect(usages).toHaveAttribute("aria-busy", "true");
		await usages.press("ArrowLeft");
		await expect(usages).toBeHidden();
		await sharedPage.getByRole("menuitem", { name: "View usage", exact: true }).hover();
		await expect(row).toBeVisible();
		await expect(usages).toHaveAttribute("aria-busy", "true");
		expect(await requestCount()).toBe(1);
		await row.focus();
		await sharedPage.evaluate(() => Reflect.get(window, "finishUsagePortion")());
		await expect(usages.getByRole("status")).toContainText("Some catalogs have not been checked");
		const unchecked = usages.getByRole("group", { name: "Could not check", exact: true });
		const unavailable = unchecked.getByRole("menuitem", { name: "Unavailable catalog", exact: true });
		await expect(unavailable).toBeVisible();
		await expect(usages.getByRole("group").last()).toHaveAccessibleName("Could not check");
		await expect(unavailable).toHaveAttribute("href", "/gitlab.test/gx/test/unavailable/master/-/");
		await expect(row).toBeFocused();
		await expect(usages).toHaveAttribute("aria-busy", "false");
		await usages.press("ArrowLeft");
		await expect(usages).toBeHidden();
		await sharedPage.getByRole("menuitem", { name: "View usage", exact: true }).hover();
		await expect(unavailable).toBeVisible();
		await expect(usages).toHaveAttribute("aria-busy", "false");
		expect(await requestCount()).toBe(1);
		await usages.screenshot({ path: testInfo.outputPath("partial-coverage.png") });
		await unavailable.hover();
		const diagnostic = sharedPage.getByRole("tooltip", { name: /^Unavailable catalog / });
		await expect(diagnostic).toContainText("Some articles or the materials they use could not be read.");
		await expect(diagnostic).toContainText(
			"Open the catalog and check these articles and their fragments and templates.",
		);
		await expect(diagnostic).toContainText("Unreadable article");
		await sharedPage.screenshot({ animations: "disabled", path: testInfo.outputPath("partial-diagnostic.png") });
	} finally {
		await sharedPage.evaluate(() => Reflect.get(window, "finishUsagePortion")?.());
	}
	await closeMenu(sharedPage);
	await openUsage(sharedPage, fragmentsPanel, "Usage fragment 0");
	await expect(usages).toHaveAttribute("aria-busy", "false");
	await expect(usages.getByRole("status")).toHaveCount(0);
	await expect(usages.getByRole("group", { name: "Could not check", exact: true })).toHaveCount(0);
	expect(await requestCount()).toBe(2);
	await expect(row).toBeVisible();
});

test("reports an interrupted stream through the standard dialog", async ({
	sharedPage,
	openArticle,
	openFragmentsPicker,
	fragmentsPanel,
}) => {
	await openArticle("host", { host: reference(0) });
	await sharedPage.evaluate(async () => {
		const command = (await window.debug.commands()).elements.fragment.getMaterialUsages;
		const execute = command.do.bind(command);
		command.do = async (args) => {
			const result = await execute(args);
			const iterator = async function* () {
				for await (const line of result.iterator) {
					const event = JSON.parse(line);
					if (event.type !== "catalog") return;
					yield line;
				}
			};
			return { ...result, iterator: iterator() };
		};
	});
	await (await openFragmentsPicker()).manage.click();
	await fragmentsPanel.switchTo("workspace");
	await openUsage(sharedPage, fragmentsPanel, "Usage fragment 0");
	await expect(sharedPage.getByRole("dialog").filter({ hasText: "Try again" })).toBeVisible();
});

test("discards a closed opening and completes empty with zero downloaded coverage", async ({
	sharedPage,
	openArticle,
	openFragmentsPicker,
	fragmentsPanel,
}) => {
	await openArticle("host", { host: reference(0) });
	await sharedPage.evaluate(async () => {
		const app = await window.app!;
		const command = (await window.debug.commands()).elements.fragment.getMaterialUsages;
		const execute = command.do.bind(command);
		await Reflect.get(app.searcherManager.getSearcher(), "withMeasurement").call(
			app.searcherManager.getSearcher(),
			async (service) => {
				const membership = Reflect.get(service, "_usageMembership").bind(service);
				Reflect.set(service, "_usageMembership", (workspace, query) =>
					query.selectionReference.id === "usage-fragment-5" ? new Map() : membership(workspace, query),
				);
			},
		);
		let openings = 0;
		command.do = async (args) => {
			const result = await execute(args);
			const opening = ++openings;
			const iterator = async function* () {
				for await (const line of result.iterator) {
					const event = JSON.parse(line);
					if (opening === 1 && event.type === "catalog" && event.items.length) {
						const proceed = new Promise<void>((resolve) =>
							Reflect.set(window, "releaseClosedUsage", resolve),
						);
						yield line;
						await proceed;
					} else yield line;
				}
			};
			return { ...result, iterator: iterator() };
		};
	});
	await (await openFragmentsPicker()).manage.click();
	await fragmentsPanel.switchTo("workspace");
	await openUsage(sharedPage, fragmentsPanel, "Usage fragment 0");
	try {
		await expect(menu(sharedPage).getByRole("menuitem").first()).toBeVisible();
		await expect(menu(sharedPage)).toHaveAttribute("aria-busy", "true");
		await closeMenu(sharedPage);
		await openUsage(sharedPage, fragmentsPanel, "Usage fragment 5");
		await expect(menu(sharedPage).getByRole("status")).toContainText("Fragment is not used in any articles");
		await sharedPage.evaluate(() => Reflect.get(window, "releaseClosedUsage")());
		await expect(menu(sharedPage).getByRole("menuitem")).toHaveCount(0);
		await expect(menu(sharedPage)).toHaveAttribute("aria-busy", "false");
	} finally {
		await sharedPage.evaluate(() => Reflect.get(window, "releaseClosedUsage")?.());
	}
});

test("opens an empty template consumer and shows type-specific unused states", async ({
	sharedPage,
	openArticle,
	templatesPanel,
	fragmentsPanel,
	openFragmentsPicker,
	editor,
}) => {
	await openArticle("blank");
	await writeLocalCatalog(sharedPage, "usage-empty", {
		".doc-root.yaml": "title: Empty template catalog\nsyntax: xml\n",
		"consumer.md": markdown("Empty consumer", "", `template: ${template(5)}\n`),
	});
	await sharedPage.reload({ waitUntil: "domcontentloaded" });
	await (await ToolsPickerPom.openTemplates(sharedPage)).manage.click();
	await templatesPanel.switchTo("workspace");
	await openUsage(sharedPage, templatesPanel, "Usage template 5");
	await menu(sharedPage).getByRole("menuitem", { name: "Empty consumer", exact: true }).click();
	await expect(editor.body.getByText("Empty consumer", { exact: true })).toBeVisible();
	await expect(sharedPage.getByText("The article has no content to highlight.", { exact: true })).toBeVisible();
	await openUsage(sharedPage, templatesPanel, "Usage template 4");
	await expect(menu(sharedPage)).toHaveAttribute("aria-busy", "false");
	await expect(menu(sharedPage).getByRole("status")).toContainText("Template is not used in any articles");
	await closeMenu(sharedPage);
	await templatesPanel.panel.getByRole("button", { name: "Close", exact: true }).click();
	await (await openFragmentsPicker()).manage.click();
	await fragmentsPanel.switchTo("workspace");
	await openUsage(sharedPage, fragmentsPanel, "Usage fragment 5");
	await expect(menu(sharedPage).getByRole("status")).toContainText("Fragment is not used in any articles");
});
