import Path from "@core/FileProvider/Path/Path";
import asyncUtils from "@core/utils/asyncUtils";
import { uniqueName } from "@core/utils/uniqueName";
import type UiLanguage from "@ext/localization/core/model/Language";
import { addEvent, Level } from "@ext/loggers/opentelemetry";
import type ParserContext from "@ext/markdown/core/Parser/ParserContext/ParserContext";
import type ParserContextFactory from "@ext/markdown/core/Parser/ParserContext/ParserContextFactory";
import { getPluginParseSignature } from "@plugins/store";
import type { WidgetsAsset } from "../assets/WidgetsAsset";
import type { HomeSections } from "../layout/homeLayoutTypes";
import { validContentNode } from "../layout/validateContentWidget";
import { allLayoutWidgets, sectionWidgets } from "../layout/validateHomeSections";
import type { WidgetDocument } from "../layout/widgetDocuments";
import { referencedWidgetResources, toWidgetResourceName, widgetResourceSrc } from "../layout/widgetFiles";
import {
	type ContentNode,
	type ContentWidgetLayoutItem,
	isSectionItem,
	isWidgetItem,
	type WorkspaceLayout,
	type WorkspaceLayoutItem,
} from "../WorkspaceConfig";

/** The text block follows links by their app address; a path relative to its markdown would point nowhere. */
const withoutLinkPaths = (node: ContentNode): ContentNode => ({
	...node,
	...(node.marks && {
		marks: node.marks.map((mark) =>
			mark.type === "link" ? { ...mark, attrs: { ...mark.attrs, resourcePath: "" } } : mark,
		),
	}),
	...(node.content && { content: node.content.map(withoutLinkPaths) }),
});

export type SavedTextBlock = ContentWidgetLayoutItem & { props: { document: ContentNode } };

/** Text blocks the user saves: a shared one is not theirs, and one the page could not read has no document. */
export const savedTextBlocks = (sections: HomeSections): SavedTextBlock[] =>
	Array.from(sectionWidgets(sections).values()).filter(
		(widget): widget is SavedTextBlock => widget.widget === "content" && !widget.shared && !!widget.props.document,
	);

type LoadedDocument = { document: ContentNode; resources?: Record<string, string> };
type RenderedBlock = { document: ContentNode; embedded: Map<string, Buffer>; markdown: string };
type CachedDocument = { markdown: string; parser: ParserContext["parser"]; document: Promise<ContentNode> };
// Entries belong to workspace assets and parser configuration, never a global list of workspace paths.
const parsedDocuments = new WeakMap<WidgetsAsset, WeakMap<ParserContextFactory, Map<string, CachedDocument>>>();
const checkedDocument = (document: ContentNode, id: string): ContentNode => {
	if (document?.type !== "doc" || !validContentNode(document)) throw new Error(`Invalid widget document: ${id}`);
	return document;
};
const replacePaths = (value: unknown, replacements: Map<string, string>): unknown => {
	if (typeof value === "string") return replacements.get(value) ?? value;
	if (Array.isArray(value)) return value.map((child) => replacePaths(child, replacements));
	if (value && typeof value === "object")
		return Object.fromEntries(
			Object.entries(value).map(([key, child]) => [key, replacePaths(child, replacements)]),
		);
	return value;
};

/** Home page text blocks as editor documents, read from and written to `widgets/<id>.md`. */
export default class HomeWidgetDocuments {
	private readonly _read = new Map<string, Promise<LoadedDocument | null>>();
	private readonly _writtenDocuments = new Map<string, ContentNode>();

	constructor(
		private readonly _widgets: WidgetsAsset,
		private readonly _contexts: ParserContextFactory,
		private readonly _language: UiLanguage,
		private readonly _loadResource?: (id: string, name: string) => Promise<Buffer>,
	) {}

	/** Gives every text block its document; one whose markdown can't be parsed is left without it. */
	async withDocuments(items: WorkspaceLayoutItem[]): Promise<WorkspaceLayoutItem[]> {
		return Promise.all(
			items.map(async (item): Promise<WorkspaceLayoutItem> => {
				if (isSectionItem(item)) return { ...item, items: await this.withDocuments(item.items) };
				if (!isWidgetItem(item)) return item;
				if (item.hash) {
					const cached = await this._widgets.getCloudContent(item.id);
					if (cached?.hash !== item.hash) return item;
					if (item.widget === "html") return { ...item, props: { ...item.props, html: cached.html } };
				}
				if (item.widget !== "content") return item;
				const loaded = await this._readOnce(item);
				const {
					document: _document,
					resources: _resources,
					...props
				} = item.props as typeof item.props & {
					resources?: Record<string, string>;
				};
				return { ...item, props: { ...props, ...loaded } };
			}),
		);
	}

	/** A missing saved file is unreadable; a new widget already has its editor document in memory. */
	async read(id: string): Promise<ContentNode> {
		const markdown = await this._widgets.getMarkdown(id);
		if (markdown === null) throw new Error(`Missing widget Markdown: ${id}`);
		return this._parse(id, markdown);
	}
	private async _parse(id: string, markdown: string): Promise<ContentNode> {
		const context = await this._context(id);
		let factories = parsedDocuments.get(this._widgets);
		if (!factories) {
			factories = new WeakMap();
			parsedDocuments.set(this._widgets, factories);
		}
		let cache = factories.get(this._contexts);
		if (!cache) {
			cache = new Map();
			factories.set(this._contexts, cache);
		}
		const key = JSON.stringify([
			id,
			this._language,
			context.getBasePath().value,
			context.getDiagramRendererServerUrl(),
			getPluginParseSignature(),
		]);
		let entry = cache.get(key);
		if (!entry || entry.markdown !== markdown || entry.parser !== context.parser) {
			entry = {
				markdown,
				parser: context.parser,
				document: context.parser
					.parse(markdown, context)
					.then((parsed) => checkedDocument(parsed.tree as ContentNode, id)),
			};
			cache.delete(key);
			cache.set(key, entry);
			// Cap entries and retained source bytes; old workspace assets remain collectible.
			let sourceSize = Array.from(cache.values()).reduce((size, value) => size + value.markdown.length, 0);
			while (cache.size > 100 || sourceSize > 12_000_000) {
				const oldest = cache.keys().next().value;
				if (oldest === undefined) break;
				const removed = cache.get(oldest);
				if (removed) sourceSize -= removed.markdown.length;
				cache.delete(oldest);
			}
		}
		try {
			return structuredClone(await entry.document);
		} catch (error) {
			if (cache.get(key) === entry) cache.delete(key);
			throw error;
		}
	}

	/** Rewrites the markdown only when it changed. */
	async write(widget: SavedTextBlock): Promise<void> {
		const { document, embedded, markdown } = await this._render(widget);
		for (const [name, bytes] of embedded) await this._widgets.setResource(widget.id, name, bytes);
		if ((await this._widgets.getMarkdown(widget.id)) !== markdown)
			await this._widgets.setMarkdown(widget.id, markdown);
		this._writtenDocuments.set(widget.id, document);
	}
	/** Sends locally staged bytes separately and keeps references to untouched GES attachments. */
	async exportManifests(
		sections: HomeSections,
		versions: Record<string, Record<string, string>>,
		stage: (id: string, name: string, bytes: Buffer) => Promise<string>,
	): Promise<WidgetDocument[]> {
		const manifests: WidgetDocument[] = [];
		for (const block of savedTextBlocks(sections)) {
			const { id } = block;
			const previous = versions[id] ?? {};
			const { document, embedded, markdown } = await this._render(block, Object.keys(previous));
			const resources: Record<string, string> = Object.create(null);
			for (const name of referencedWidgetResources(id, document)) {
				const bytes = embedded.get(name) ?? (await this._widgets.getLocalResource(id, name));
				if (bytes !== null) resources[name] = `upload:${await stage(id, name, bytes)}`;
				else if (Object.hasOwn(previous, name)) resources[name] = previous[name];
				else throw new Error(`Missing widget attachment: ${id}/${name}`);
			}
			manifests.push({ id, markdown, resources });
		}
		return manifests;
	}

	/** Exports only the blocks that differ from their cached GES Cloud version: an unchanged one downloads nothing. */
	async exportChanged(sections: HomeSections): Promise<WidgetDocument[]> {
		const exported = await asyncUtils.mapAsync(savedTextBlocks(sections), async (block) => {
			const rendered = await this._render(block);
			return (await this._matchesCachedVersion(block, rendered)) ? null : this._export(block.id, rendered);
		});
		return exported.filter((document) => document !== null);
	}

	private async _export(id: string, { document, embedded, markdown }: RenderedBlock): Promise<WidgetDocument> {
		const resources: Record<string, string> = Object.create(null);
		for (const name of referencedWidgetResources(id, document)) {
			const bytes =
				embedded.get(name) ??
				(await this._widgets.getResource(id, name)) ??
				(await this._loadResource?.(id, name));
			if (bytes == null) throw new Error(`Missing widget attachment: ${id}/${name}`);
			resources[name] = bytes.toString("base64");
		}
		return { id, markdown, resources };
	}

	/** A file overwritten in place keeps its name and the Markdown, so only its bytes tell the change. */
	private async _matchesCachedVersion({ id, hash }: SavedTextBlock, { document, embedded, markdown }: RenderedBlock) {
		if (!hash || embedded.size > 0 || (await this._widgets.getCloudContent(id))?.hash !== hash) return false;
		if ((await this._widgets.getMarkdown(id)) !== markdown) return false;
		for (const name of referencedWidgetResources(id, document)) {
			const local = await this._widgets.getLocalResource(id, name);
			if (local && !(await this._widgets.getCloudResource(id, hash, name))?.equals(local)) return false;
		}
		return true;
	}

	private async _render(widget: SavedTextBlock, sharedNames?: string[]): Promise<RenderedBlock> {
		const { document, resources: embedded } = await this._prepare(widget, sharedNames);
		const context = await this._context(widget.id);
		const markdown = await context.formatter.render(withoutLinkPaths(structuredClone(document)), context);
		return { document, embedded, markdown };
	}

	/** Legacy bytes move to files on save only; export chooses names without changing disk. */
	private async _prepare({ id, props }: SavedTextBlock, sharedNames: string[] = []) {
		checkedDocument(props.document, id);
		const replacements = new Map<string, string>();
		const resources = new Map<string, Buffer>();
		const embedded = (props as { resources?: Record<string, string> }).resources ?? {};
		const taken = new Map(
			(Object.keys(embedded).length ? [...sharedNames, ...(await this._widgets.resourceNames(id))] : []).map(
				(name) => [name.toLowerCase(), name],
			),
		);
		for (const [src, data] of Object.entries(embedded)) {
			const bytes = Buffer.from(data, "base64");
			const base = toWidgetResourceName(src);
			const dot = base.lastIndexOf(".");
			const [stem, ext] = dot > 0 ? [base.slice(0, dot), base.slice(dot)] : [base, ""];
			const conflicts: string[] = [];
			for (;;) {
				const name = uniqueName(stem, conflicts, ext, undefined, true);
				const actual = taken.get(name.toLowerCase());
				const existing = actual
					? (resources.get(actual) ?? (await this._widgets.getResource(id, actual)))
					: null;
				if (actual && !existing?.equals(bytes)) {
					conflicts.push(name);
					continue;
				}
				const chosen = actual ?? name;
				taken.set(chosen.toLowerCase(), chosen);
				resources.set(chosen, bytes);
				replacements.set(src, widgetResourceSrc(id, chosen));
				break;
			}
		}
		return { document: replacePaths(props.document, replacements) as ContentNode, resources };
	}

	/** Once the layout is saved: drops the files a saved document no longer refers to and the removed text blocks. */
	async prune(saved: SavedTextBlock[], layout: WorkspaceLayout): Promise<void> {
		for (const { id, props } of saved) {
			const referenced = referencedWidgetResources(id, this._writtenDocuments.get(id) ?? props.document);
			const referencedNames = new Set(Array.from(referenced, (name) => name.toLowerCase()));
			const unused = (await this._widgets.resourceNames(id)).filter(
				(name) => !referencedNames.has(name.toLowerCase()),
			);
			await this._widgets.deleteResources(id, unused);
		}
		const kept = new Set(
			Array.from(allLayoutWidgets(layout).values())
				.filter((widget) => widget.widget === "content" || widget.hash)
				.map((widget) => widget.id),
		);
		const removed = (await this._widgets.ids()).filter((id) => !kept.has(id));
		await Promise.all(removed.map((id) => this._widgets.delete(id)));
	}

	private async _readWidget(item: ContentWidgetLayoutItem): Promise<LoadedDocument> {
		const markdown = await this._widgets.getMarkdown(item.id);
		if (markdown !== null) return { document: await this._parse(item.id, markdown) };
		if (!item.props.document) throw new Error(`Missing widget Markdown: ${item.id}`);
		// Legacy display must not write assets on a GET, especially on a read-only docportal.
		const resources = (item.props as { resources?: Record<string, string> }).resources;
		if (
			resources !== undefined &&
			(!resources ||
				typeof resources !== "object" ||
				Array.isArray(resources) ||
				Object.values(resources).some(
					(bytes) =>
						typeof bytes !== "string" ||
						!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(bytes),
				))
		)
			throw new Error(`Invalid legacy widget resources: ${item.id}`);
		return { document: checkedDocument(item.props.document, item.id), ...(resources ? { resources } : {}) };
	}

	private _readOnce(item: ContentWidgetLayoutItem): Promise<LoadedDocument | null> {
		const { id } = item;
		if (!this._read.has(id))
			this._read.set(
				id,
				this._readWidget(item).catch((error: unknown) => {
					addEvent("unreadable-widget", Level.Important, { id, error: String(error) });
					return null;
				}),
			);
		return this._read.get(id);
	}

	private _context(id: string) {
		return this._contexts.fromHomeWidget(new Path(["widgets", `${id}.md`]), this._language);
	}
}
