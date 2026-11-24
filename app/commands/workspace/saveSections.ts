import { ResponseKind } from "@app/types/ResponseKind";
import { DesktopModeMiddleware } from "@core/Api/middleware/DesktopModeMiddleware";
import type Context from "@core/Context/Context";
import { convertContentToUiLanguage } from "@ext/localization/locale/translate";
import type { HomeSections } from "@ext/workspace/layout/homeLayoutTypes";
import { mergeWorkspaceLayoutItems } from "@ext/workspace/layout/mergeSections";
import { layoutWidgets, sectionWidgets, validateHomeSections } from "@ext/workspace/layout/validateHomeSections";
import { resolveWorkspaceLayout, withWorkspaceLayoutItems } from "@ext/workspace/layout/workspaceLayout";
import HomeWidgetDocuments, { savedTextBlocks } from "@ext/workspace/widgets/HomeWidgetDocuments";
import { Command } from "../../types/Command";

type SaveSectionsPayload = { ctx: Context; sections: HomeSections; scope: "personal" | "global" };

const saveSections: Command<SaveSectionsPayload, void> = Command.create({
	path: "workspace/saveSections",

	kind: ResponseKind.json,

	middlewares: [new DesktopModeMiddleware()],

	async do({ ctx, sections, scope }) {
		const wm = this._app.wm;
		const workspace = await wm.current();
		const { config } = wm.getWorkspaceConfig(workspace.path());
		const current = config.inner();

		const isGlobal = (!current.enterprise?.gesUrl && !current.enterpriseCloud?.url) || scope === "global";
		const layoutScope = isGlobal ? "global" : "personal";

		const layout = resolveWorkspaceLayout(current);
		const previousItems = isGlobal ? layout.items : (layout.personal?.items ?? layout.items);
		const previousWidgets = layoutWidgets(previousItems);
		const broken = validateHomeSections(sections, previousWidgets);
		if (broken) throw new Error(`Invalid home widget: ${broken.widgetId}`);

		const widgets = wm.getWorkspaceAssets(workspace.path()).widgets;
		// A failed legacy import has no Markdown backup. Keep its original JSON
		// intact by rejecting the save instead of dropping the only document.
		for (const item of sectionWidgets(sections).values()) {
			const before = previousWidgets.get(item.id);
			if (
				item.widget === "content" &&
				!item.shared &&
				!item.props.document &&
				before?.widget === "content" &&
				before.props.document &&
				(await widgets.getMarkdown(item.id)) === null
			)
				throw new Error(`Cannot save unreadable legacy text block: ${item.id}`);
		}
		const documents = new HomeWidgetDocuments(
			widgets,
			this._app.parserContextFactory,
			convertContentToUiLanguage(ctx.contentLanguage),
		);
		const textBlocks = savedTextBlocks(sections);
		for (const textBlock of textBlocks) await documents.write(textBlock);

		const items = mergeWorkspaceLayoutItems(current, sections, layoutScope);
		const next = withWorkspaceLayoutItems(current, items, layoutScope);

		config.update(next);
		await config.save();
		await documents.prune(textBlocks, resolveWorkspaceLayout(next));
	},

	params(ctx, _q, body: Omit<SaveSectionsPayload, "ctx">) {
		return { ctx, ...body };
	},
});

export default saveSections;
