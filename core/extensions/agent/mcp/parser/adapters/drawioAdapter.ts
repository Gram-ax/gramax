import assert from "assert";
import { MCP_PROMPT_MAP } from "../../../prompts/mcpPromptMap";
import { DrawioReader } from "../drawioReader";
import { MarkdownDocumentParser } from "../markdownParser";
import {
	type ArticleAdapter,
	type ArticleAdapterContext,
	formatTagAttrs,
	readLinkedText,
	replaceIndentedTags,
} from "./adapter";

const DRAWIO_STORAGE_TAG_RE = /<drawio\s+([^>]+)\s*\/>/gi;
const DRAWIO_AGENT_BLOCK_RE = /<drawio(\s[^>]*?)?(?<!\/)>([\s\S]*?)<\/drawio>/gi;

export class DrawioAdapter implements ArticleAdapter {
	async expandToAgentView(storageMarkdown: string, context: ArticleAdapterContext): Promise<string> {
		if (!storageMarkdown.includes("<drawio")) return storageMarkdown;
		const articlePath = context.item.ref.path.value;

		return replaceIndentedTags(storageMarkdown, DRAWIO_STORAGE_TAG_RE, async (match) => {
			const attrs = MarkdownDocumentParser.parseXmlAttrs(match[1] ?? "");
			const diagram = await DrawioAdapter._readDiagram(context, articlePath, attrs.path);
			if (diagram === null) return match[0];
			return `<drawio${formatTagAttrs(attrs)}>\n${diagram}\n</drawio>`;
		});
	}

	async applyAgentViewToStorage(agentMarkdown: string, context: ArticleAdapterContext): Promise<string> {
		if (!agentMarkdown.includes("<drawio")) return agentMarkdown;
		const articlePath = context.item.ref.path.value;

		return replaceIndentedTags(agentMarkdown, DRAWIO_AGENT_BLOCK_RE, async (match) => {
			const attrs = MarkdownDocumentParser.parseXmlAttrs(match[1] ?? "");
			const diagram = await DrawioAdapter._readDiagram(context, articlePath, attrs.path);
			assert(diagram !== null, MCP_PROMPT_MAP.drawio.readOnly);
			return `<drawio${formatTagAttrs(attrs)} />`;
		});
	}

	private static async _readDiagram(
		context: ArticleAdapterContext,
		articlePath: string,
		src: string | undefined,
	): Promise<string | null> {
		if (!src?.trim()) return null;
		const source = await readLinkedText(context, articlePath, src);
		return source ? DrawioReader.toAgentText(source) : null;
	}
}
