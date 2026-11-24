import type Application from "@app/types/Application";
import type Context from "@core/Context/Context";
import type { GesCloudApi } from "@ext/enterprise-cloud/GesCloudApi";
import { convertContentToUiLanguage } from "@ext/localization/locale/translate";
import type { WidgetsAsset } from "@ext/workspace/assets/WidgetsAsset";
import type { HomeLayoutEditScope, HomeSections } from "@ext/workspace/layout/homeLayoutTypes";
import { mergeWorkspaceLayoutItems } from "@ext/workspace/layout/mergeSections";
import { layoutWidgets } from "@ext/workspace/layout/validateHomeSections";
import type { WidgetPayload } from "@ext/workspace/layout/widgetDocuments";
import type { WorkspaceLayoutItem } from "@ext/workspace/WorkspaceConfig";
import HomeWidgetDocuments from "@ext/workspace/widgets/HomeWidgetDocuments";

type SaveApp = Pick<Application, "wm" | "parserContextFactory">;

const currentWidgets = (app: SaveApp) => app.wm.getWorkspaceAssets(app.wm.current().path()).widgets;

const mergedItems = (app: SaveApp, sections: HomeSections, scope: HomeLayoutEditScope) =>
	mergeWorkspaceLayoutItems(app.wm.getWorkspaceConfig(app.wm.current().path()).config.inner(), sections, scope);

const homeWidgetDocuments = (
	app: SaveApp,
	ctx: Context,
	loadResource?: (id: string, name: string) => Promise<Buffer>,
) =>
	new HomeWidgetDocuments(
		currentWidgets(app),
		app.parserContextFactory,
		convertContentToUiLanguage(ctx.contentLanguage),
		loadResource,
	);

/**
 * HTML widgets whose markup differs from the one cached for their version. One GES Cloud could not read has no
 * markup to send, so the server keeps its stored content.
 */
const changedHtml = async (assets: WidgetsAsset, items: WorkspaceLayoutItem[]): Promise<WidgetPayload[]> => {
	const payloads: WidgetPayload[] = [];
	for (const widget of layoutWidgets(items).values()) {
		if (widget.widget !== "html" || typeof widget.props.html !== "string") continue;
		const cached = widget.hash ? await assets.getCloudContent(widget.id) : null;
		if (cached && cached.hash === widget.hash && cached.html === widget.props.html) continue;
		payloads.push({ type: "html", id: widget.id, html: widget.props.html });
	}
	return payloads;
};

/** Prepares a GES layout save, which carries every own text block, without changing local files. */
export const prepareHomeLayoutSave = async (
	app: SaveApp,
	ctx: Context,
	sections: HomeSections,
	scope: HomeLayoutEditScope,
) => ({
	items: mergedItems(app, sections, scope),
	widgets: await homeWidgetDocuments(app, ctx).exportAll(sections),
});

/**
 * Prepares a GES Cloud layout save without changing local files. Only own widgets changed since their cached
 * version carry content; a changed text block downloads the attachments this device never loaded.
 */
export const prepareCloudLayoutSave = async (
	app: SaveApp,
	ctx: Context,
	sections: HomeSections,
	scope: HomeLayoutEditScope,
	api: GesCloudApi,
): Promise<{ items: WorkspaceLayoutItem[]; widgets: WidgetPayload[] }> => {
	const items = mergedItems(app, sections, scope);
	const versions = layoutWidgets(items);
	const documents = homeWidgetDocuments(app, ctx, async (id, name) => {
		const hash = versions.get(id)?.hash;
		if (!hash) throw new Error("Missing widget version");
		return api.getWidgetResource(id, hash, name);
	});
	const contents = await documents.exportChanged(sections);
	const html = await changedHtml(currentWidgets(app), items);
	return {
		items,
		widgets: [...contents.map((document): WidgetPayload => ({ type: "content", ...document })), ...html],
	};
};
