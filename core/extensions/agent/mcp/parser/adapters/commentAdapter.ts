import Path from "@core/FileProvider/Path/Path";
import type { Article } from "@core/FileStructue/Article/Article";
import isSameEmail from "@core/utils/isSameEmail";
import type { Comment, CommentBlock } from "@core-ui/CommentBlock";
import { convertContentToUiLanguage } from "@ext/localization/locale/translate";
import type { JSONContent } from "@tiptap/core";
import assert from "assert";
import { MarkdownDocumentParser, MESSAGE_RE } from "../markdownParser";
import { type ArticleAdapter, type ArticleAdapterContext, replaceIndentedTags } from "./adapter";

const COMMENT_BLOCK_RE = /<comment(\s[^>]*?)?\s*(\/?)>([\s\S]*?)<\/comment>/gi;

/** A block anchor is written as the body of a container: on lines of its own, one level deeper than the tags. */
const containerBody = (raw: string) => {
	const lines = raw
		.replace(/^\s*\n/, "")
		.trimEnd()
		.split("\n");
	const indent = Math.min(
		...lines.filter((line) => line.trim()).map((line) => line.length - line.trimStart().length),
	);
	return `\n${lines.map((line) => (line.trim() ? `  ${line.slice(indent)}` : "")).join("\n")}\n`;
};

export class CommentAdapter implements ArticleAdapter {
	async expandToAgentView(storageMarkdown: string, context: ArticleAdapterContext): Promise<string> {
		if (!storageMarkdown.includes("<comment")) {
			return storageMarkdown;
		}

		const parserContext = await this._getParserContext(context);
		const commentProvider = context.catalog.customProviders.commentProvider;
		const articlePath = new Path(context.item.ref.path.value);

		return replaceIndentedTags(storageMarkdown, COMMENT_BLOCK_RE, async (match) => {
			const attrs = MarkdownDocumentParser.parseXmlAttrs(match[1] ?? "");
			const id = attrs.id?.trim();
			if (!id) {
				return match[0] ?? "";
			}

			const block = await commentProvider.getComment(id, articlePath, parserContext);
			if (!block?.comment) {
				return match[0] ?? "";
			}

			const anchorBody = match[3] ?? "";
			const messages = await this._formatMessages(block, parserContext);
			const body = messages ? `${messages}\n${anchorBody}` : anchorBody;
			return CommentAdapter._renderComment(attrs, body);
		});
	}

	async applyAgentViewToStorage(agentMarkdown: string, context: ArticleAdapterContext): Promise<string> {
		const parserContext = await this._getParserContext(context);
		const articlePath = new Path(context.item.ref.path.value);
		const commentProvider = context.catalog.customProviders.commentProvider;
		const existingIds = new Set<string>();
		const currentStorage = await context.item.getContent();
		const existingRe = new RegExp(COMMENT_BLOCK_RE.source, COMMENT_BLOCK_RE.flags);
		let existingMatch = existingRe.exec(currentStorage);
		while (existingMatch !== null) {
			const attrs = MarkdownDocumentParser.parseXmlAttrs(existingMatch[1] ?? "");
			const id = attrs.id?.trim();
			if (id) existingIds.add(id);
			existingMatch = existingRe.exec(currentStorage);
		}
		const nextIds = new Set<string>();

		const storageMarkdown = await replaceIndentedTags(agentMarkdown, COMMENT_BLOCK_RE, async (match) => {
			const attrs = MarkdownDocumentParser.parseXmlAttrs(match[1] ?? "");
			const body = match[3] ?? "";
			const messages: string[] = [];
			const parts: string[] = [];
			let lastIndex = 0;
			const messageRe = new RegExp(MESSAGE_RE.source, MESSAGE_RE.flags);
			let messageMatch = messageRe.exec(body);
			while (messageMatch !== null) {
				const full = messageMatch[0] ?? "";
				const start = messageMatch.index;
				const end = start + full.length;
				parts.push(body.slice(lastIndex, start));
				lastIndex = end;
				messages.push(messageMatch[2] ?? "");
				messageMatch = messageRe.exec(body);
			}
			parts.push(body.slice(lastIndex));
			const raw = parts.join("");
			const isBlock = /\n\s*\n/.test(parts[parts.length - 1] ?? "");
			const anchorBody = isBlock ? containerBody(raw) : raw.trim().replace(/\s*\n\s*/g, " ");
			assert(anchorBody.length > 0, "Comment anchor text is empty");
			const id = attrs.id?.trim() || commentProvider.getNewCommentId();
			nextIds.add(id);

			if (messages.length) {
				const existingComment = attrs.id?.trim()
					? await commentProvider.getComment(id, articlePath, parserContext)
					: undefined;
				const messagesUnchanged =
					!!existingComment &&
					(await this._formatMessages(existingComment, parserContext)) ===
						messages.map((m) => `<message>${m}</message>`).join("\n");
				if (!messagesUnchanged) {
					const commentBlock = await this._messagesToCommentBlock(
						messages,
						parserContext,
						context,
						existingComment,
					);
					const save = () => commentProvider.saveComment(id, commentBlock, articlePath, parserContext);
					if (context.copyWrite?.postSave) context.copyWrite.postSave.push(save);
					else await save();
				}
			}

			return CommentAdapter._renderComment({ ...attrs, id }, anchorBody);
		});

		for (const id of existingIds) {
			if (nextIds.has(id)) {
				continue;
			}
			const existing = await commentProvider.getComment(id, articlePath, parserContext);
			await this._messagesToCommentBlock([], parserContext, context, existing);
			const remove = () => commentProvider.deleteComment(id, articlePath);
			if (context.copyWrite?.postSave) context.copyWrite.postSave.push(remove);
			else await remove();
		}

		return storageMarkdown;
	}

	private async _messagesToCommentBlock(
		messages: string[],
		parserContext: Awaited<ReturnType<CommentAdapter["_getParserContext"]>>,
		context: ArticleAdapterContext,
		existingComment?: CommentBlock,
	): Promise<CommentBlock> {
		const storage = context.catalog.repo?.storage;
		const userInfo = storage
			? context.app.rp.getSourceUserInfo(context.ctx, await storage.getSourceName())
			: undefined;
		assert(userInfo?.mail, "Cannot modify comments: user is not logged in");
		const existingMessages = existingComment?.comment
			? [existingComment.comment, ...(existingComment.answers ?? [])]
			: [];
		const now = new Date().toISOString();
		const normalized: Comment[] = [];

		for (let i = 0; i < Math.max(messages.length, existingMessages.length); i++) {
			const messageBody = messages[i];
			const existing = existingMessages[i];
			if (existing && !isSameEmail(existing.user.mail, userInfo.mail)) {
				assert(messageBody != null, "Cannot edit comments of other users");
				normalized.push(existing);
				continue;
			}
			if (messageBody == null) {
				continue;
			}

			const parsed = await parserContext.parser.editParse(messageBody, parserContext as never);
			const content = (parsed?.content ?? []) as JSONContent[];
			if (existing) {
				const contentChanged = JSON.stringify(content) !== JSON.stringify(existing.content);
				normalized.push({
					content,
					dateTime: existing.dateTime,
					user: existing.user,
					...(existing.assistedByAgent || contentChanged ? { assistedByAgent: true } : {}),
				});
			} else {
				normalized.push({
					content,
					dateTime: now,
					user: {
						mail: userInfo.mail,
						name: userInfo.name || userInfo.mail,
					},
					assistedByAgent: true,
				});
			}
		}

		return {
			comment: normalized[0],
			answers: normalized.slice(1),
		};
	}

	private async _formatMessages(
		block: CommentBlock,
		parserContext: Awaited<ReturnType<CommentAdapter["_getParserContext"]>>,
	): Promise<string> {
		const items = block.comment ? [block.comment, ...(block.answers ?? [])] : [];
		const messages: string[] = [];
		for (const item of items) {
			const content = await parserContext.formatter.render(
				{ type: "doc", content: item.content as JSONContent[] },
				parserContext,
			);
			messages.push(`<message>${content}</message>`);
		}
		return messages.join("\n");
	}

	private static _renderComment(attrs: Record<string, string>, body: string): string {
		const attrsString = Object.entries(attrs)
			.filter(([, value]) => value)
			.map(([key, value]) => {
				const escaped = value
					.replace(/&/g, "&amp;")
					.replace(/"/g, "&quot;")
					.replace(/</g, "&lt;")
					.replace(/>/g, "&gt;");
				return ` ${key}="${escaped}"`;
			})
			.join("");
		return `<comment${attrsString}>${body}</comment>`;
	}

	private async _getParserContext(context: ArticleAdapterContext) {
		const article = context.item as Article;
		return context.app.parserContextFactory.fromArticle(
			article,
			context.catalog,
			convertContentToUiLanguage(context.ctx.contentLanguage || context.catalog.props.language),
		);
	}
}
