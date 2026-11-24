import type FileProvider from "@core/FileProvider/model/FileProvider";
import { PluginsAsset } from "@plugins/core/PluginsAsset";
import { LogoAsset } from "./assets/LogoAsset";
import { StyleAsset } from "./assets/StyleAsset";
import { TemplateAsset } from "./assets/TemplateAsset";
import { WidgetsAsset } from "./assets/WidgetsAsset";

export default class WorkspaceAssets {
	readonly style: StyleAsset;
	readonly logo: LogoAsset;
	readonly plugins: PluginsAsset;
	readonly wordTemplates: TemplateAsset;
	readonly pdfTemplates: TemplateAsset;
	readonly widgets: WidgetsAsset;

	constructor(private readonly _fp: FileProvider) {
		this.style = new StyleAsset(this._fp);
		this.logo = new LogoAsset(this._fp);
		this.plugins = new PluginsAsset(this._fp);
		this.wordTemplates = new TemplateAsset("word", this._fp, ["doc", "dot"]);
		this.pdfTemplates = new TemplateAsset("pdf", this._fp, ["css"]);
		this.widgets = new WidgetsAsset(this._fp);
	}
}
