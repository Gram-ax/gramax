import { Command } from "@app/types/Command";
import { ResponseKind } from "@app/types/ResponseKind";
import type Context from "@core/Context/Context";
import { GesError } from "@ext/enterprise/errors/GesError";
import { GesCloudApi } from "@ext/enterprise-cloud/GesCloudApi";
import { convertContentToUiLanguage } from "@ext/localization/locale/translate";
import { allLayoutWidgets } from "@ext/workspace/layout/validateHomeSections";
import { isWidgetId } from "@ext/workspace/layout/widgetFiles";
import type { WidgetLayoutItem } from "@ext/workspace/WorkspaceConfig";
import HomeWidgetDocuments from "@ext/workspace/widgets/HomeWidgetDocuments";
import { withWidgetCacheLock } from "./widgetCacheLock";

type LoadWidgetParams = { ctx: Context; path: string; id: string; hash: string; signal?: AbortSignal };
const loadWidget: Command<LoadWidgetParams, WidgetLayoutItem | null> = Command.create({
	path: "enterpriseCloud/loadWidget",
	kind: ResponseKind.json,
	flags: ["otel-omit-result"],
	async do({ ctx, path, id, hash, signal }) {
		if (!isWidgetId(id)) return null;
		const config = this._app.wm.getWorkspaceConfig(path).config.inner();
		const widget = allLayoutWidgets(config.layout).get(id);
		if (!config.enterpriseCloud?.url || !widget || widget.hash !== hash) return null;
		const assets = this._app.wm.getWorkspaceAssets(path).widgets;
		let cached = await assets.getCloudContent(id);
		if (cached?.hash !== hash || (widget.widget === "content" && (await assets.getMarkdown(id)) === null)) {
			const payload = await new GesCloudApi(config.enterpriseCloud.url)
				.getWidgetContent(id, hash, signal)
				.catch((error) => {
					if (error instanceof GesError || signal?.aborted) return null;
					throw error;
				});
			if (!payload) return null;
			if (payload.type !== widget.widget) return null;
			cached = await withWidgetCacheLock(assets, id, async () => {
				const current = this._app.wm.getWorkspaceConfig(path).config.inner().layout;
				const latest = allLayoutWidgets(current).get(id);
				if (latest?.hash !== hash || signal?.aborted) return null;
				if (payload.type === "content") {
					await assets.deleteResources(id, await assets.resourceNames(id));
					await assets.setMarkdown(id, payload.markdown);
					cached = { hash, resourceNames: payload.resourceNames };
				} else cached = { hash, html: payload.html, resourceNames: [] };
				await assets.setCloudContent(id, cached);
				return cached;
			});
			if (!cached) return null;
		}

		const documents = new HomeWidgetDocuments(
			assets,
			this._app.parserContextFactory,
			convertContentToUiLanguage(ctx.contentLanguage),
		);
		const loaded: WidgetLayoutItem =
			widget.widget === "html"
				? { ...widget, props: { ...widget.props, html: cached.html } }
				: { ...widget, props: { ...widget.props, document: await documents.read(id) } };
		const current = this._app.wm.getWorkspaceConfig(path).config.inner().layout;
		const latest = allLayoutWidgets(current).get(id);
		return latest?.hash === hash && !signal?.aborted ? loaded : null;
	},
	params(ctx, q, _body, signal) {
		return { ctx, path: q.path, id: q.id, hash: q.hash, signal };
	},
});

export default loadWidget;
