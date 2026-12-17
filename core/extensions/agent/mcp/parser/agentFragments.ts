import type Context from "@core/Context/Context";
import type { Catalog } from "@core/FileStructue/Catalog/Catalog";
import type ContextualCatalog from "@core/FileStructue/Catalog/ContextualCatalog";
import ArticleProvider from "@ext/articleProvider/logic/ArticleProvider";
import type { ResolvedArticle } from "@ext/articleProvider/logic/ArticleScopes";
import type { FragmentError } from "@ext/markdown/elements/fragment/edit/model/types";
import getFragmentScope from "@ext/markdown/elements/fragment/logic/getFragmentScope";
import { missingFragment } from "@ext/markdown/elements/fragment/logic/resolveFragment";
import getFragmentErrorMessage from "@ext/markdown/elements/fragment/render/logic/getFragmentErrorMessage";
import assert from "assert";
import { agentConfig } from "../../core/agentConfig";
import { CatalogItemLookup } from "../utils/catalogPaths";
import { replaceTags } from "./adapters/adapter";
import { FRAGMENT_BLOCK_RE, MarkdownDocumentParser } from "./markdownParser";

export const FRAGMENT_STORAGE_TAG_RE = /<fragment(?=[\s/>])([^>]*?)\/>|\[fragment:([^\]\n]*)\]/gi;

export type FragmentTag = { id: string; type?: string };

export type FragmentView =
	| { tag: FragmentTag; error: string }
	| { tag: FragmentTag; resolved: ResolvedArticle; address: CatalogItemLookup; body?: string };

export type FragmentEdit = { tag: FragmentTag; body: string } & (
	| { resolved: ResolvedArticle; title?: undefined }
	| { resolved?: undefined; title: string }
);

export class AgentFragments {
	private constructor() {}

	static hasStorageTags(markdown: string): boolean {
		return /<fragment[\s/>]|\[fragment:/i.test(markdown);
	}

	static matchOutsideCode(markdown: string, pattern: RegExp): RegExpExecArray[] {
		const code = MarkdownDocumentParser.getCodeRanges(markdown);
		return Array.from(markdown.matchAll(pattern)).filter(
			({ index }) => !code.some(({ start, end }) => start <= index && index < end),
		);
	}

	static replaceOutsideCode(
		markdown: string,
		pattern: RegExp,
		replace: (match: RegExpExecArray) => Promise<string>,
	): Promise<string> {
		const tags = new Set(AgentFragments.matchOutsideCode(markdown, pattern).map(({ index }) => index));
		return replaceTags(markdown, pattern, async (match) => (tags.has(match.index) ? replace(match) : match[0]));
	}

	static fromStorageTag(match: RegExpExecArray | RegExpMatchArray): FragmentTag {
		if (match[1] === undefined) return { id: (match[2] ?? "").split(":")[0]!.trim() };
		return AgentFragments.fromAttrs(MarkdownDocumentParser.parseXmlAttrs(match[1]));
	}

	static fromAttrs({ id = "", type }: Record<string, string>): FragmentTag {
		return type ? { id: id.trim(), type } : { id: id.trim() };
	}

	static key({ id, type }: FragmentTag): string {
		return JSON.stringify([getFragmentScope(type) ?? null, id]);
	}

	static itemPathOf(id: string): string {
		return `${agentConfig.fragmentPrefix}/${id}`;
	}

	static async view(catalog: ContextualCatalog, tag: FragmentTag, embeddingChain: string[]) {
		const failed = (error?: FragmentError) => ({ tag, error: getFragmentErrorMessage(error) });
		if (!tag.id) return failed();
		const scope = getFragmentScope(tag.type);
		const { resolved, unavailable } = await ArticleProvider.lookup(catalog, "fragment", tag.id, scope);
		if (!resolved) return failed((await missingFragment(catalog, tag.id, scope, unavailable)).error);
		const path = resolved.article.ref.path.value;
		if (embeddingChain.includes(path)) return failed({ reason: "cycle", id: tag.id, path });
		return { tag, resolved };
	}

	static ownerOf(ctx: Context, catalog: ContextualCatalog, { owner }: ResolvedArticle): ContextualCatalog {
		return owner === catalog ? catalog : (owner as Catalog).ctx(ctx);
	}

	static async addressOf(owner: ContextualCatalog, { article }: ResolvedArticle): Promise<CatalogItemLookup> {
		const id = article.ref.path.name;
		if ((await owner.customProviders.fragmentProvider.getArticle(id)) === article)
			return new CatalogItemLookup(owner.name, AgentFragments.itemPathOf(id), article.getTitle() ?? "");
		return CatalogItemLookup.fromCatalogItem(owner, article);
	}

	static formatBlock(view: FragmentView): string {
		const own = AgentFragments._formatAttrs(view.tag);
		if ("error" in view) return `<fragment${own} error="${AgentFragments._attrValue(view.error)}" />`;
		const { catalogName, itemPath, title } = view.address.asAgentJSON();
		const attrs = `${own} title="${AgentFragments._attrValue(title)}" href="${catalogName}/${itemPath}"`;
		if (view.body === undefined) return `<fragment${attrs} />`;
		return `<fragment${attrs}>\n${view.body}\n</fragment>`;
	}

	static formatForReader(view: FragmentView, inline: boolean): string {
		if ("error" in view) return `<fragment error="${AgentFragments._attrValue(view.error)}" />`;
		assert(view.body !== undefined, `Fragment "${view.tag.id}" was not read`);
		if (inline) return view.body;
		return `<fragment title="${AgentFragments._attrValue(view.address.title)}">\n${view.body}\n</fragment>`;
	}

	static blockLines(agentMarkdown: string): Map<number, string> {
		const lines = new Map<number, string>();
		for (const match of AgentFragments.matchOutsideCode(agentMarkdown, FRAGMENT_BLOCK_RE)) {
			const href = MarkdownDocumentParser.parseXmlAttrs(match[1] ?? "").href;
			if (!href || match[2] === undefined) continue;
			const first = agentMarkdown.slice(0, match.index).split("\n").length;
			const count = match[0].split("\n").length;
			for (let line = first; line < first + count; line++) lines.set(line, href);
		}
		return lines;
	}

	static formatStorageTag(tag: FragmentTag): string {
		return `<fragment${AgentFragments._formatAttrs(tag)} />`;
	}

	private static _formatAttrs({ id, type }: FragmentTag): string {
		return type ? ` id="${id}" type="${type}"` : ` id="${id}"`;
	}

	private static _attrValue(value: string): string {
		return value.replace(/\s+/g, " ").replace(/"/g, "'").replace(/</g, "‹").replace(/>/g, "›");
	}
}
