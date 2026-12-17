import type FileProvider from "@core/FileProvider/model/FileProvider";
import type YamlFileConfig from "@core/utils/YamlFileConfig";
import { PluginsAsset } from "@plugins/core/PluginsAsset";
import { LogoAsset } from "./assets/LogoAsset";
import { StyleAsset } from "./assets/StyleAsset";
import { TemplateAsset } from "./assets/TemplateAsset";
import { WidgetsAsset } from "./assets/WidgetsAsset";
import type { WorkspaceConfig } from "./WorkspaceConfig";

export default class WorkspaceAssets {
	readonly style: StyleAsset;
	readonly logo: LogoAsset;
	readonly plugins: PluginsAsset;
	readonly wordTemplates: TemplateAsset;
	readonly pdfTemplates: TemplateAsset;
	readonly widgets: WidgetsAsset;

	constructor(
		fp: FileProvider,
		private readonly _config: YamlFileConfig<WorkspaceConfig>,
	) {
		this.style = new StyleAsset(fp);
		this.logo = new LogoAsset(fp);
		this.plugins = new PluginsAsset(fp);
		this.wordTemplates = new TemplateAsset("word", fp, ["doc", "dot"]);
		this.pdfTemplates = new TemplateAsset("pdf", fp, ["css"]);
		this.widgets = new WidgetsAsset(fp);
	}

	async getPlugins() {
		const excluded = this._config.get("enterprise")?.pluginSyncFailures;
		return excluded === "all" ? { plugins: [], errors: [] } : this.plugins.getAll(excluded);
	}
}
