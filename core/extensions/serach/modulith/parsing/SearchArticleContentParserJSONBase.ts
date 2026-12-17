import type { ReadonlyCatalog } from "@core/FileStructue/Catalog/ReadonlyCatalog";
import { isDebugLoggingEnabled } from "@ext/loggers/isDebugLoggingEnabled";
import { logWarn } from "@ext/loggers/opentelemetry";
import type { FragmentReference } from "@ext/markdown/elements/fragment/edit/model/types";
import { NOTE_TITLE_NODE } from "@ext/markdown/elements/note/logic/noteTitleNode";
import type { JSONContent } from "@tiptap/core";

export interface SearchFragment {
	items: JSONContent[];
	owner: ReadonlyCatalog;
	path: string;
}

export interface SearchFragmentOccurrence {
	fragment: SearchFragment;
	reference: FragmentReference;
}

export interface SearchArticleContentParserJSONBaseOptions {
	items: JSONContent[];
	/** `within` is the catalog that owns the enclosing fragment; absent at the article's top level. */
	getFragmentItems: (fragment: FragmentReference, within?: ReadonlyCatalog) => Promise<SearchFragment | undefined>;
	getPropertyValue: (id: string) => string | undefined;
	readResource?: (src: string) => Promise<string | undefined>;
}

export const collectFragmentUsageChains = async (
	items: JSONContent[],
	getFragmentItems: SearchArticleContentParserJSONBaseOptions["getFragmentItems"],
	onFragment: (chain: SearchFragmentOccurrence[]) => void,
): Promise<boolean> => {
	const expanded = new Set<string>();
	let complete = true;
	const visit = async (items: JSONContent[], chain: SearchFragmentOccurrence[]): Promise<void> => {
		for (const item of items) {
			if (item.type === "source-comment" || item.type === "inline-source-comment" || item.type === "html")
				continue;
			if (item.type === "gitConflict") {
				await visit(
					item.content?.find((side) => side.attrs?.kind === "mine")?.content ??
						item.content?.[0]?.content ??
						[],
					chain,
				);
				continue;
			}
			const references: FragmentReference[] =
				item.type === "fragment"
					? [{ id: item.attrs?.id, type: item.attrs?.type }]
					: (item.marks ?? [])
							.filter((mark) => mark.type === "fragment-link")
							.map((mark) => ({ id: mark.attrs?.id, type: mark.attrs?.type }));
			for (const reference of references) {
				if (!reference.id) continue;
				const fragment = await getFragmentItems(reference, chain.at(-1)?.fragment.owner);
				if (!fragment) continue;
				if (
					chain.some(
						(step) =>
							step.fragment.owner.name === fragment.owner.name && step.fragment.path === fragment.path,
					)
				) {
					complete = false;
					continue;
				}
				const next = [...chain, { fragment, reference }];
				onFragment(next);
				const key = JSON.stringify([fragment.owner.name, fragment.path]);
				if (expanded.has(key)) continue;
				expanded.add(key);
				await visit(fragment.items, next);
			}
			if (item.type !== "fragment") await visit(item.content ?? [], chain);
		}
	};
	await visit(items, []);
	return complete;
};

export abstract class SearchArticleContentParserJSONBase<
	TOptions extends SearchArticleContentParserJSONBaseOptions = SearchArticleContentParserJSONBaseOptions,
> {
	protected _expandedFragments: SearchFragmentOccurrence[] = [];
	protected _complete = true;

	constructor(protected readonly _options: TOptions) {}

	/** False once a node failed to parse: the result lacks its text. */
	get complete(): boolean {
		return this._complete;
	}

	protected abstract _parseInlineFragment(items: JSONContent[]): Promise<void>;
	protected abstract _handleHeading(title: string, level?: number): void;
	protected abstract _addText(text: string): void;
	protected abstract _handleNote(note: JSONContent): Promise<void>;
	protected abstract _handleTab(tab: JSONContent): Promise<void>;
	protected async _handleTabs(tabs: JSONContent): Promise<void> {
		await this._parseItems(tabs.content);
	}
	/** A scenario shows one step at a time, so each step is a block of its own under the step title. */
	protected abstract _handleStep(step: JSONContent): Promise<void>;
	protected abstract _handleTable(item: JSONContent): Promise<void>;
	protected abstract _handleDiagrams(item: JSONContent): Promise<void>;
	protected abstract _handleDrawio(item: JSONContent): Promise<void>;
	protected abstract _handleDbBlock(item: JSONContent): Promise<void>;

	protected async _handleParagraph(item: JSONContent): Promise<void> {
		const text = item.content?.map((x) => this._getText(x)).join("");
		if (text) {
			this._addText(text);
		}
	}

	private async _handleFragmentLinks(paragraph: JSONContent): Promise<void> {
		let previousLink: JSONContent["attrs"];
		for (const item of paragraph.content ?? []) {
			const link = item.marks?.find((mark) => mark.type === "fragment-link")?.attrs;
			if (link && (!previousLink || link.id !== previousLink.id || link.type !== previousLink.type)) {
				await this._handleFragment({ attrs: link }, true);
			}
			previousLink = link;
		}
	}

	protected async _handleFragment(fragment: JSONContent, inline = false): Promise<void> {
		if (!fragment.attrs?.id) return;

		const { id, type } = fragment.attrs;
		const reference = { id, type };
		const resolved = await this._options.getFragmentItems(
			reference,
			this._expandedFragments.at(-1)?.fragment.owner,
		);
		if (!resolved) return;
		if (this._expandedFragments.some((expanded) => expanded.fragment.path === resolved.path)) {
			this._complete = false;
			return;
		}

		this._expandedFragments.push({ fragment: resolved, reference });
		try {
			if (inline) await this._parseInlineFragment(resolved.items);
			else await this._parseItems(resolved.items);
		} finally {
			this._expandedFragments.pop();
		}
	}

	protected _splitNote(note: JSONContent): { title: string; body: JSONContent[] } {
		const [first, ...rest] = note.content ?? [];
		if (first?.type === NOTE_TITLE_NODE)
			return { title: this._jsonToString(first).replace(/\r?\n/g, " "), body: rest };
		return { title: note.attrs?.title ?? "", body: note.content ?? [] };
	}

	protected _jsonToString(json: JSONContent): string {
		return json.content?.map((x) => this._getText(x)).join("") ?? "";
	}

	protected _getText(item: JSONContent) {
		return item.type === "inline-property" && item.attrs.bind
			? (this._options.getPropertyValue(item.attrs.bind) ?? item.text)
			: item.text;
	}

	protected async _resolveDiagramDefinition(node: JSONContent): Promise<string> {
		const inline = typeof node.attrs?.content === "string" ? node.attrs.content.trim() : "";
		if (inline) return inline;

		const src = node.attrs?.src;
		if (typeof src !== "string" || !src.trim() || !this._options.readResource) return "";

		const fromFile = await this._options.readResource(src);
		return (fromFile ?? "").trim();
	}

	protected async _parseItems(items?: JSONContent[]): Promise<void> {
		if (!items) return;

		for (const item of items) {
			try {
				await this._parseItem(item);
			} catch (error) {
				this._complete = false;
				if (isDebugLoggingEnabled()) {
					logWarn("search-parse-item-failed", error);
				}
			}
		}
	}

	private async _parseItem(item: JSONContent): Promise<void> {
		if (!item) return;

		switch (item.type) {
			case "paragraph": {
				await this._handleParagraph(item);
				await this._handleFragmentLinks(item);
				break;
			}
			case "heading":
				this._handleHeading(this._jsonToString(item), item.attrs.level);
				await this._handleFragmentLinks(item);
				break;
			case "code_block":
				this._addText(this._jsonToString(item));
				break;
			case "table":
				await this._handleTable(item);
				break;
			case "note":
				await this._handleNote(item);
				break;
			case "bulletList":
			case "orderedList":
				await this._parseItems(item.content?.flatMap((x) => x.content));
				break;
			case "tabs":
				await this._handleTabs(item);
				break;
			case "tab":
				await this._handleTab(item);
				break;
			case "step":
				await this._handleStep(item);
				break;
			case "fragment":
				await this._handleFragment(item);
				break;
			case "diagrams":
				await this._handleDiagrams(item);
				break;
			case "drawio":
				await this._handleDrawio(item);
				break;
			case "db-diagram":
			case "db-table":
				await this._handleDbBlock(item);
				break;
			// Only the side that is in the article. Walking all three indexes the base — which the reader
			// never sees anywhere — and the incoming text, which nobody has accepted yet.
			case "gitConflict":
				await this._parseItems(
					item.content?.find((side) => side.attrs?.kind === "mine")?.content ?? item.content?.[0]?.content,
				);
				break;
			case "horizontal_rule":
			case "openapi":
			case "image":
			case "video":
			case "view":
			case "html":
			case "source-comment":
			case "inline-source-comment":
				break;
			default:
				await this._parseItems(item.content);
				break;
		}
	}
}
