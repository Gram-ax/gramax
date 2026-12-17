import DiagramType from "@core/components/Diagram/DiagramType";
import Path from "@core/FileProvider/Path/Path";
import isSaltSource from "@ext/markdown/elements/diagrams/diagrams/salt/isSaltSource";
import saltText from "@ext/markdown/elements/diagrams/diagrams/salt/saltText";
import { extractTextsBpmn } from "@ext/serach/modulith/parsing/extractTextsBpmn";
import { extractTextsMermaid } from "@ext/serach/modulith/parsing/extractTextsMermaid";
import { extractTextsSvg } from "@ext/serach/modulith/parsing/extractTextsSvg";
import { plantUmlToSvg } from "@ext/serach/modulith/parsing/plantUmlToSvg";
import {
	SearchArticleContentParserJSONBase,
	type SearchArticleContentParserJSONBaseOptions,
} from "@ext/serach/modulith/parsing/SearchArticleContentParserJSONBase";
import type {
	ArticleLanguage,
	SearchArticleItemMetadata,
	SearchArticleItems,
} from "@ext/serach/modulith/SearchArticle";
import { getLocalizedString } from "@ext/serach/modulith/utils/getLocalizedString";
import type { Table } from "@ext/tableDB/table";
import type { ArticleId } from "@ics/article-search/article";
import { ArticleItemCollector } from "@ics/article-search/article";
import type { JSONContent } from "@tiptap/core";

export interface SearchArticleContentParserOptions extends SearchArticleContentParserJSONBaseOptions {
	articleId: ArticleId;
	title: string;
	getDiagramRendererServerUrl?: () => Promise<string | undefined>;
	getDbDiagramTexts?: (src: string, tags: string, primary: string) => Promise<string[] | undefined>;
	getDrawioTexts?: (src: string) => Promise<string[]>;
	getLinkId: (fileName: Path) => string | undefined;
	lang: ArticleLanguage;
}

const diagramTitle = (item: JSONContent) => (item.attrs?.title != null ? String(item.attrs.title).trim() : "");

export default class SearchArticleContentParser extends SearchArticleContentParserJSONBase<SearchArticleContentParserOptions> {
	private readonly _collector: ArticleItemCollector<SearchArticleItemMetadata>;
	private _filterableTabs = false;

	constructor(options: SearchArticleContentParserOptions) {
		super(options);
		this._collector = new ArticleItemCollector(options.articleId, options.title);
	}

	async parse(): Promise<SearchArticleItems> {
		await this._parseItems(this._options.items);
		return this._collector.finish();
	}

	protected _addText(text: string): void {
		if (!text?.length) return;
		this._collector.addText(text);
	}

	protected async _parseInlineFragment(items: JSONContent[]): Promise<void> {
		this._collector.enterBlock("");
		try {
			await this._parseItems(items);
		} finally {
			this._collector.exitBlock();
		}
	}

	protected _handleHeading(title: string, level?: number): void {
		this._collector.enterHeading(title ?? "", level ?? this._collector.curLevel() + 1);
	}

	protected async _handleNote(note: JSONContent): Promise<void> {
		const { title, body } = this._splitNote(note);
		if (title) this._collector.enterBlock(title);
		await this._parseItems(body);
		if (title) this._collector.exitBlock();
	}

	protected async _handleTabs(tabs: JSONContent): Promise<void> {
		const previous = this._filterableTabs;
		this._filterableTabs = tabs.content?.some((tab) => tab.attrs?.property?.length > 0) ?? false;
		try {
			await super._handleTabs(tabs);
		} finally {
			this._filterableTabs = previous;
		}
	}

	protected async _handleTab(tab: JSONContent): Promise<void> {
		this._collector.enterBlock(
			tab.attrs?.title ?? tab.attrs?.name ?? "",
			this._filterableTabs ? { type: "tab", properties: tab.attrs?.property ?? [] } : undefined,
		);
		await this._parseItems(tab.content);
		this._collector.exitBlock();
	}

	protected async _handleStep(step: JSONContent): Promise<void> {
		this._collector.enterBlock(step.attrs?.title ?? "");
		await this._parseItems(step.content);
		this._collector.exitBlock();
	}

	protected async _handleTable(table: JSONContent): Promise<void> {
		for (const row of table.content ?? []) {
			for (const cell of row.content ?? []) {
				if (cell.content) {
					await this._parseItems(cell.content);
				}
			}
		}
	}

	protected async _handleParagraph(item: JSONContent): Promise<void> {
		const buffer = [];

		item.content?.forEach((x) => {
			if (x.type === "text" && x.marks?.length > 0) {
				const filePath = x.marks.find((y) => y.type === "file")?.attrs.resourcePath;
				if (filePath != null) {
					this._addText(buffer.join(""));
					buffer.length = 0;

					const fileName = new Path(filePath);
					const link = this._options.getLinkId(fileName);
					if (link != null) {
						this._collector.addEmbLink(x.text ?? "", link);
						return;
					}
				}
			}

			buffer.push(this._getText(x));
		});

		if (buffer.length > 0) this._addText(buffer.join(""));
	}

	protected async _handleDiagrams(item: JSONContent): Promise<void> {
		if (item.attrs?.diagramName === DiagramType.mermaid) {
			await this._addDiagramTexts(item, item.attrs.diagramName, (def) => extractTextsMermaid(def));
		}
		if (item.attrs?.diagramName === DiagramType.bpmn) {
			await this._addDiagramTexts(item, item.attrs.diagramName, (def) => extractTextsBpmn(def));
		}
		if (item.attrs?.diagramName === DiagramType.salt) {
			await this._addDiagramTexts(item, item.attrs.diagramName, async (def) => saltText(def));
		}
		if (item.attrs?.diagramName === DiagramType["plant-uml"]) await this._addPlantUmlTexts(item);
	}

	// Salt is drawn by Gramax itself; only the rest of PlantUML needs the diagram service.
	private async _addPlantUmlTexts(item: JSONContent): Promise<void> {
		const definition = await this._resolveDiagramDefinition(item);
		const type = DiagramType["plant-uml"];
		if (definition && isSaltSource(definition))
			return this._addDiagram(diagramTitle(item), type, saltText(definition));

		const diagramRendererServerUrl = await this._options.getDiagramRendererServerUrl?.();
		if (!diagramRendererServerUrl) return;
		const texts = definition
			? await extractTextsSvg(await plantUmlToSvg(definition, diagramRendererServerUrl))
			: [];
		this._addDiagram(diagramTitle(item), type, texts);
	}

	protected async _handleDrawio(item: JSONContent): Promise<void> {
		const { content, src } = item.attrs ?? {};
		const inline = typeof content === "string" && content.trim();
		if (this._options.getDrawioTexts && !inline && typeof src === "string" && src.trim()) {
			this._addDiagram(diagramTitle(item), "drawio", await this._options.getDrawioTexts(src));
			return;
		}
		await this._addDiagramTexts(item, "drawio", (def) => extractTextsSvg(def));
	}

	protected async _handleDbBlock(item: JSONContent): Promise<void> {
		if (item.type === "db-diagram") await this._addDbDiagram(item.attrs);
		else this._addDbTable(item.attrs?.object as Table);
	}

	private _addDbTable(object: Table): void {
		if (!object) return;
		this._addText(object.code);
		const title = object.title ? getLocalizedString(object.title, this._options.lang) : null;
		if (title) this._addText(title);
		const description = object.description ? getLocalizedString(object.description, this._options.lang) : null;
		if (description) this._addText(description);

		object.fields.forEach((x) => {
			this._addText(x.code);
			this._addText(x.sqlType);
			const fieldTitle = x.title ? getLocalizedString(x.title, this._options.lang) : null;
			const fieldDescription = x.description ? getLocalizedString(x.description, this._options.lang) : null;
			const combined = `${fieldTitle ?? ""} ${fieldDescription ?? ""}`.trim();
			if (combined) this._addText(combined);
		});
	}

	private async _addDiagramTexts(
		item: JSONContent,
		diagramType: string,
		resolveDisplayTexts: (definition: string) => Promise<string[]>,
	): Promise<void> {
		const definition = await this._resolveDiagramDefinition(item);
		const displayTexts = definition ? await resolveDisplayTexts(definition) : [];

		this._addDiagram(diagramTitle(item), diagramType, displayTexts);
	}

	private async _addDbDiagram(attributes: Record<string, string>): Promise<void> {
		const src = attributes?.src;
		if (!src || !this._options.getDbDiagramTexts) return;
		const texts = await this._options.getDbDiagramTexts(src, attributes?.tags ?? "", attributes?.primary ?? "");
		if (!texts) return;
		this._addDiagram("", "Db-diagram", texts);
	}

	private _addDiagram(title: string, diagramType: string, texts: string[]) {
		this._collector.enterBlock(title, { type: "diagram", diagramType });
		texts.forEach((x) => {
			this._addText(x);
		});
		this._collector.exitBlock();
	}
}
