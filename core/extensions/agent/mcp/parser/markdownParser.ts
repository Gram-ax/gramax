import dedentContainers from "@ext/markdown/core/Parser/MdParser/dedentContainers";
import MdParser, { type HiddenRange } from "@ext/markdown/core/Parser/MdParser/MdParser";
import Tokenizer from "@ext/markdown/core/render/logic/Markdoc/src/tokenizer";
import getChildTextId from "@ext/markdown/elements/heading/logic/getChildTextId";
import assert from "assert";
import { agentConfig } from "../../core/agentConfig";

export type MarkdownHeading = {
	id: string;
	level: number;
	title: string;
	lineStart: number;
	lineEnd: number;
	charStart?: number;
	charEnd?: number;
	children: MarkdownHeading[];
};

export type HeadingAnchor = { id: string; title: string };

export const MESSAGE_RE = /<message(\s[^>]*)?>([\s\S]*?)<\/message>/gi;

export class MarkdownDocumentParser {
	private constructor() {}

	private static readonly _ATTR_PAIR_RE = /(\w+)\s*=\s*(["'])(.*?)\2/g;
	private static readonly _tokenizer = new Tokenizer({ linkify: false });
	private static readonly _mdParser = new MdParser();

	static splitFirstParagraph(markdown: string): { firstParagraph: string; rest: string } {
		const [firstParagraph = "", ...rest] = markdown.replace(/\r\n/g, "\n").split(/\n\s*\n/);
		return { firstParagraph, rest: rest.join("\n\n") };
	}

	static getHeadingHierarchy(
		source: string,
		includeMarkdownHeadings = true,
		anchors?: HeadingAnchor[],
	): MarkdownHeading[] {
		return MarkdownDocumentParser._getHeadingHierarchy(
			source,
			agentConfig.readMaxChars,
			includeMarkdownHeadings,
			anchors,
		);
	}

	static getHeadingSectionMarkdown(
		source: string,
		headingId: string,
		includeMarkdownHeadings = true,
		anchors?: HeadingAnchor[],
	): string {
		const { lineStart, lineEnd, charStart, charEnd } = MarkdownDocumentParser._findHeading(
			source,
			headingId,
			includeMarkdownHeadings,
			anchors,
		);
		return MarkdownDocumentParser._getLineRangeMarkdown(source, lineStart, lineEnd, charStart, charEnd);
	}

	static applyHeadingSectionEdit(
		source: string,
		headingId: string,
		content: string,
		anchors?: HeadingAnchor[],
	): string {
		const { lineStart, lineEnd } = MarkdownDocumentParser._findHeading(source, headingId, true, anchors);
		const headingLine = source.split("\n")[lineStart - 1]!;
		const aligned = MarkdownDocumentParser._alignToIndent(content, MarkdownDocumentParser._indentOf(headingLine));
		return MarkdownDocumentParser._applyLineRangeEdit(source, lineStart, lineEnd, aligned);
	}

	static parseXmlAttrs(attrString: string): Record<string, string> {
		const attrs: Record<string, string> = {};
		MarkdownDocumentParser._ATTR_PAIR_RE.lastIndex = 0;
		let match = MarkdownDocumentParser._ATTR_PAIR_RE.exec(attrString);
		while (match !== null) {
			attrs[match[1]!] = match[3] ?? "";
			match = MarkdownDocumentParser._ATTR_PAIR_RE.exec(attrString);
		}
		return attrs;
	}

	private static _indentOf(line: string): number {
		let column = 0;
		for (const char of line) {
			if (char === "\t") column += 4 - (column % 4);
			else if (char === " ") column++;
			else break;
		}
		return column;
	}

	private static _reindent(line: string, indent: number): string {
		return " ".repeat(indent) + line.trimStart();
	}

	private static _containerEnd(lines: string[]): number {
		const open: string[] = [];
		for (let i = 0; i < lines.length; i++) {
			const tag = /^\s*<(\/?)([\w-]+)[^>]*?(\/?)>/.exec(lines[i]!);
			if (!tag || tag[3]) continue;
			if (!tag[1]) open.push(tag[2]!);
			else if (open.at(-1) === tag[2]) open.pop();
			else return i;
		}
		return lines.length;
	}

	private static _alignToIndent(content: string, indent: number): string {
		const lines = content.split("\n");
		const headingIndex = lines.findIndex((line) => line.trim());
		if (headingIndex === -1) return content;
		const end = MarkdownDocumentParser._containerEnd(lines);
		const bodyIndents = lines
			.slice(headingIndex + 1, end)
			.filter((line) => line.trim())
			.map((line) => MarkdownDocumentParser._indentOf(line));
		const bodyShift = bodyIndents.length ? Math.max(0, indent - Math.min(...bodyIndents)) : 0;
		return lines
			.map((line, i) => {
				if (i === headingIndex)
					return MarkdownDocumentParser._reindent(
						line,
						Math.max(indent, MarkdownDocumentParser._indentOf(line)),
					);
				if (i <= headingIndex || i >= end || !line.trim() || !bodyShift) return line;
				return MarkdownDocumentParser._reindent(line, MarkdownDocumentParser._indentOf(line) + bodyShift);
			})
			.join("\n");
	}

	private static _applyLineRangeEdit(source: string, lineStart: number, lineEnd: number, content: string): string {
		const lines = source.split("\n");
		const replacement = content.length === 0 ? [] : content.split("\n");
		const lineCount = lines.length;

		let startIndex: number;
		let endIndexExclusive: number;
		if (lineEnd === lineStart - 1) {
			assert(
				lineStart >= 1 && lineStart <= lineCount + 1,
				`Invalid insert position: lineStart=${lineStart} (file has ${lineCount} lines)`,
			);
			startIndex = lineStart - 1;
			endIndexExclusive = lineStart - 1;
		} else {
			assert(
				lineStart <= lineEnd,
				`Invalid range: lineStart (${lineStart}) > lineEnd (${lineEnd}) and not an insert (lineEnd must be lineStart - 1)`,
			);
			assert(
				lineStart >= 1 && lineEnd <= lineCount && lineStart <= lineCount,
				`Invalid replace range: ${lineStart}–${lineEnd} (file has ${lineCount} lines)`,
			);
			startIndex = lineStart - 1;
			endIndexExclusive = lineEnd;
		}

		return [...lines.slice(0, startIndex), ...replacement, ...lines.slice(endIndexExclusive)].join("\n");
	}

	private static _getLineRangeMarkdown(
		source: string,
		lineStart: number,
		lineEnd: number,
		charStart?: number,
		charEnd?: number,
	): string {
		let text = source
			.split("\n")
			.slice(lineStart - 1, lineEnd)
			.join("\n");
		if (charStart !== undefined && charEnd !== undefined) {
			text = text.slice(charStart, charEnd);
		}
		return text;
	}

	private static _findHeading(
		source: string,
		headingId: string,
		includeMarkdownHeadings: boolean,
		anchors: HeadingAnchor[] | undefined,
	): MarkdownHeading {
		const heading = MarkdownDocumentParser._findHeadingRecursive(
			MarkdownDocumentParser.getHeadingHierarchy(source, includeMarkdownHeadings, anchors),
			headingId,
		);
		assert(heading, `Heading with id "${headingId}" not found.`);
		return heading;
	}

	private static _findHeadingRecursive(headings: MarkdownHeading[], headingId: string): MarkdownHeading | undefined {
		for (const node of headings) {
			if (node.id === headingId) return node;
			const found = MarkdownDocumentParser._findHeadingRecursive(node.children, headingId);
			if (found) return found;
		}
		return undefined;
	}

	private static _getUniqueHeadingId(baseId: string, usedIds: Set<string>): string {
		let id = baseId;
		for (let suffix = 1; usedIds.has(id); suffix++) id = `${baseId}-${suffix}`;
		return id;
	}

	private static _withAnchors<T>(headings: T[], anchors: HeadingAnchor[]): Array<T & HeadingAnchor> {
		assert(
			headings.length === anchors.length,
			`Article has ${anchors.length} headings, but its markdown has ${headings.length}.`,
		);
		return headings.map((heading, i) => ({ ...heading, ...anchors[i]! }));
	}

	private static _withTitleIds<T extends { title: string; lineStart: number }>(
		headings: T[],
	): Array<T & { id: string }> {
		const usedIds = new Set<string>();
		return headings.map((heading) => {
			const id = MarkdownDocumentParser._getUniqueHeadingId(
				getChildTextId(heading.title) || `h-${heading.lineStart}`,
				usedIds,
			);
			usedIds.add(id);
			return { ...heading, id };
		});
	}

	private static _getHiddenLines(source: string, lines: string[]): Set<number> {
		const ranges: HiddenRange[] = [
			...MarkdownDocumentParser._mdParser.getHiddenRanges(source),
			...[...source.matchAll(MESSAGE_RE)].map((match) => ({
				start: match.index,
				end: match.index + match[0].length,
			})),
		];
		const hidden = new Set<number>();
		let offset = 0;
		lines.forEach((line, i) => {
			if (ranges.some(({ start, end }) => start <= offset && offset < end)) hidden.add(i);
			offset += line.length + 1;
		});
		return hidden;
	}

	private static _getFlatHeadings(source: string, anchors: HeadingAnchor[] | undefined): MarkdownHeading[] {
		const lines = source.split("\n");
		const hiddenLines = MarkdownDocumentParser._getHiddenLines(source, lines);
		const tokens = MarkdownDocumentParser._tokenizer.tokenize(dedentContainers(source));
		const found = tokens.flatMap((token, i) =>
			token.type === "heading_open" && token.map && !hiddenLines.has(token.map[0])
				? [
						{
							level: Number(token.tag.slice(1)),
							title: tokens[i + 1]?.content.trim() ?? "",
							lineStart: token.map[0] + 1,
						},
					]
				: [],
		);
		const raw = anchors
			? MarkdownDocumentParser._withAnchors(found, anchors)
			: MarkdownDocumentParser._withTitleIds(found);

		return raw.map((h, i) => {
			const level = h.level;
			let lineEnd = lines.length;
			for (let j = i + 1; j < raw.length; j++) {
				if (raw[j]!.level <= level) {
					lineEnd = raw[j]!.lineStart - 1;
					break;
				}
			}
			return { ...h, lineEnd, children: [] };
		});
	}

	private static _getHeadingHierarchy(
		content: string,
		maxChars: number,
		includeMarkdownHeadings: boolean,
		anchors: HeadingAnchor[] | undefined,
	): MarkdownHeading[] {
		const lines = content.split("\n");
		const flat = includeMarkdownHeadings ? MarkdownDocumentParser._getFlatHeadings(content, anchors) : [];
		if (flat.length === 0 && content.length <= maxChars) return [];

		const root: MarkdownHeading = {
			id: "",
			level: 0,
			title: "",
			lineStart: 1,
			lineEnd: lines.length || 1,
			children: [],
		};
		const stack: MarkdownHeading[] = [];
		for (const cur of flat) {
			const node: MarkdownHeading = {
				id: cur.id,
				level: cur.level,
				title: cur.title,
				lineStart: cur.lineStart,
				lineEnd: cur.lineEnd,
				children: [],
			};
			while (stack.length && stack[stack.length - 1]!.level >= node.level) stack.pop();
			const parent = stack[stack.length - 1];
			if (parent) parent.children.push(node);
			else root.children.push(node);
			stack.push(node);
		}

		const headingHierarchy = MarkdownDocumentParser._getHeadingHierarchyRecursive(root, lines, maxChars);
		return headingHierarchy[0].children;
	}

	private static _getHeadingHierarchyRecursive(
		node: MarkdownHeading,
		lines: string[],
		maxChars: number,
	): MarkdownHeading[] {
		const children = node.children.flatMap((child) =>
			MarkdownDocumentParser._getHeadingHierarchyRecursive(child, lines, maxChars),
		);

		const slice = (start: number, end: number) => lines.slice(start - 1, end).join("\n");
		const chunkMeta = node.id
			? {
					baseId: node.id,
					level: node.level,
					title: node.title,
				}
			: undefined;

		if (node.children.length === 0) {
			if (slice(node.lineStart, node.lineEnd).length <= maxChars) return [{ ...node, children: [] }];
			const chunks = MarkdownDocumentParser._splitChunks(
				lines,
				node.lineStart,
				node.lineEnd,
				maxChars,
				chunkMeta,
			);
			return node.id ? chunks : [{ ...node, children: chunks }];
		}

		const preambleEnd = node.children[0]!.lineStart - 1;
		const preamble = preambleEnd >= node.lineStart ? slice(node.lineStart, preambleEnd) : "";
		const nodeContentLength = slice(node.lineStart, node.lineEnd).length;
		const preambleChunks =
			preamble.length > maxChars || (!node.id && nodeContentLength > maxChars && preamble.trim().length > 0)
				? MarkdownDocumentParser._splitChunks(lines, node.lineStart, preambleEnd, maxChars, chunkMeta)
				: [];

		return [{ ...node, children: [...preambleChunks, ...children] }];
	}

	private static _getChunkHeading(
		meta: { baseId: string; title: string } | undefined,
		chunkIndex: number,
		charStart?: number,
		charEnd?: number,
	): { id: string; title: string } {
		const id = meta ? `${meta.baseId}-chunk~${chunkIndex}` : `chunk~${chunkIndex}`;
		const label = meta ? `${meta.title} chunk~${chunkIndex}` : `chunk~${chunkIndex}`;
		const title =
			charStart !== undefined && charEnd !== undefined ? `${label} [chars ${charStart + 1}:${charEnd}]` : label;
		return { id, title };
	}

	private static _splitChunks(
		lines: string[],
		lineStart: number,
		lineEnd: number,
		maxChars: number,
		meta?: { baseId: string; level: number; title: string },
	): MarkdownHeading[] {
		const chunks: MarkdownHeading[] = [];
		let curStart = lineStart;
		let chunkIndex = 1;

		const pushChunk = (start: number, end: number, charStart?: number, charEnd?: number) => {
			const { id, title } = MarkdownDocumentParser._getChunkHeading(meta, chunkIndex, charStart, charEnd);
			chunks.push({
				id,
				level: meta?.level ?? 1,
				title,
				lineStart: start,
				lineEnd: end,
				...(charStart !== undefined && charEnd !== undefined ? { charStart, charEnd } : {}),
				children: [],
			});
			chunkIndex++;
		};

		while (curStart <= lineEnd) {
			const line = lines[curStart - 1] ?? "";
			if (line.length > maxChars) {
				for (let pos = 0; pos < line.length; pos += maxChars) {
					pushChunk(curStart, curStart, pos, Math.min(pos + maxChars, line.length));
				}
				curStart++;
				continue;
			}

			let curEnd = curStart;
			let size = 0;

			while (curEnd <= lineEnd) {
				const nextLine = lines[curEnd - 1] ?? "";
				if (nextLine.length > maxChars) break;

				const separator = curEnd > curStart ? 1 : 0;
				const addSize = separator + nextLine.length;
				if (size + addSize > maxChars && curEnd > curStart) break;
				size += addSize;
				curEnd++;
			}

			pushChunk(curStart, curEnd - 1);
			curStart = curEnd;
		}

		return chunks;
	}
}
