import type { Page } from "@playwright/test";
import { evaluateOnApp } from "@utils/app";

export async function catalogItemExists(page: Page, catalogName: string, itemPath: string): Promise<boolean> {
	return evaluateOnApp(
		page,
		async ({ catalogName, itemPath }) => {
			const app = await window.app!;
			await app.wm.current().refreshCatalog(catalogName);
			const catalog = await app.wm.current().getContextlessCatalog(catalogName);
			try {
				const fullPath = window.debug.intoPath(`${catalogName}/${itemPath}`);
				const item = catalog.findItemByItemPath(fullPath);
				return item != null;
			} catch {
				return false;
			}
		},
		{ catalogName, itemPath },
	);
}

export async function getArticleContent(page: Page, catalogName: string, itemPath: string): Promise<string | null> {
	return evaluateOnApp(
		page,
		async ({ catalogName, itemPath }) => {
			const app = await window.app!;
			await app.wm.current().refreshCatalog(catalogName);
			const catalog = await app.wm.current().getContextlessCatalog(catalogName);
			try {
				const fullPath = window.debug.intoPath(`${catalogName}/${itemPath}`);
				const item = catalog.findItemByItemPath(fullPath);
				if (item?.type !== "article") return null;
				const article = catalog.findArticleByItemRef(item.ref);
				return await article.getContent();
			} catch {
				return null;
			}
		},
		{ catalogName, itemPath },
	);
}

/**
 * Навык живёт не в дереве каталога, а у провайдера в `.gramax/agent/skills/<id>.md`, и имя файла —
 * сгенерированный id. Поэтому читаем через сам провайдер по имени навыка, а не по пути, как соседние
 * хелперы.
 */
export async function getAgentSkillContentByName(
	page: Page,
	catalogName: string,
	skillName: string,
): Promise<string | null> {
	return evaluateOnApp(
		page,
		async ({ catalogName, skillName }) => {
			const app = await window.app!;
			await app.wm.current().refreshCatalog(catalogName);
			const ctx = await app.contextFactory.fromWeb({ language: "ru" });
			const catalog = await app.wm.current().getContextlessCatalog(catalogName);
			const provider = catalog.customProviders.agentResourcesProvider;
			await provider.readArticles();
			const skill = await provider.getSkillByName(app, ctx, window.commands, skillName);
			return skill?.content ?? null;
		},
		{ catalogName, skillName },
	);
}
