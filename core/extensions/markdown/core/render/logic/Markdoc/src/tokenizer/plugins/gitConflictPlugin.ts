import { conflictMarker } from "@ext/markdown/elements/gitConflict/logic/conflictMarkers";
import { parseGitConflict } from "@ext/markdown/elements/gitConflict/logic/gitConflict";
import type MarkdownIt from "markdown-it/lib";
import type Token from "markdown-it/lib/token";
import { linesBeforeRewrite } from "../sourceBeforeRewrite";

// Git cuts sides by lines: a block opened on one side may close on the other, which breaks the node tree.
const balancedSideTokens = (
	tokens: Token[],
	state: { Token: new (type: string, tag: string, nesting: number) => Token },
) => {
	const open: Token[] = [];
	const kept = tokens.filter((token) => {
		if (token.nesting === 1) open.push(token);
		else if (token.nesting === -1 && !open.pop()) return false;
		return true;
	});

	return [
		...kept,
		...open.reverse().map((token) => {
			const close = new state.Token(token.type.replace(/_open$/, "_close"), token.tag, -1);
			close.block = token.block;
			// Every later rule reads a Markdoc close tag through `meta.tag`, the grammar's own shape.
			if (token.meta?.tag) close.meta = { tag: token.meta.tag };
			return close;
		}),
	];
};

// A side can keep a `<tab>` whose `<tabs>` stayed on the other side. Alone it is markup nothing can
// read, and resolving the conflict would write it into the article, so the tag goes and its text stays.
const CONTAINER_TAG: Record<string, string> = { tab: "tabs" };

const unwrappedOrphanTags = (tokens: Token[]) => {
	const open: { index: number; tag?: string }[] = [];
	const dropped = new Set<number>();

	tokens.forEach((token, index) => {
		if (token.nesting === 1) {
			const tag = token.meta?.tag;
			const container = tag ? CONTAINER_TAG[tag] : undefined;
			if (container && !open.some((entry) => entry.tag === container)) dropped.add(index);
			open.push({ index, tag });
			return;
		}
		if (token.nesting !== -1) return;
		const opened = open.pop();
		if (opened && dropped.has(opened.index)) dropped.add(index);
	});

	return tokens.filter((_, index) => !dropped.has(index));
};

export function gitConflictPlugin(md: MarkdownIt) {
	function block(state, startLine, endLine, silent) {
		const start = state.bMarks[startLine] + state.tShift[startLine];
		const firstLine = state.src.slice(start, state.eMarks[startLine]);

		if (conflictMarker(firstLine)?.kind !== "open") {
			return false;
		}

		let nextLine = startLine + 1;
		let foundMid = false;
		let foundEnd = false;

		while (nextLine < endLine) {
			const lineStart = state.bMarks[nextLine] + state.tShift[nextLine];
			const lineEnd = state.eMarks[nextLine];
			const kind = conflictMarker(state.src.slice(lineStart, lineEnd))?.kind;

			if (kind === "mid") {
				foundMid = true;
			} else if (kind === "close") {
				foundEnd = true;
				break;
			}

			nextLine++;
		}

		if (!foundMid || !foundEnd) {
			return false;
		}

		if (silent) {
			return true;
		}

		// What is kept here is written back verbatim, so it has to be the bytes git wrote, not the
		// ones `preParse` rewrote on the way in.
		const raw =
			linesBeforeRewrite(state.env, state.src, startLine, nextLine) ??
			state.src.slice(state.bMarks[startLine], state.eMarks[nextLine]);
		const conflict = parseGitConflict(raw);
		if (!conflict) return false;

		const open = state.push("gitConflict_open", "git-conflict", 1);
		open.block = true;
		open.map = [startLine, nextLine + 1];
		open.meta = { raw };

		const sideTokenTypes = {
			base: "gitConflictBaseSide",
			incoming: "gitConflictIncomingSide",
			mine: "gitConflictMineSide",
		} as const;

		const pushSide = (kind: "mine" | "base" | "incoming", label: string, side: string) => {
			const tokenType = sideTokenTypes[kind];
			const sideOpen = state.push(`${tokenType}_open`, "git-conflict-side", 1);
			sideOpen.block = true;
			sideOpen.meta = { kind, label, raw: side };
			const sideTokens = [];
			md.block.parse(side, md, state.env, sideTokens);
			state.tokens.push(...unwrappedOrphanTags(balancedSideTokens(sideTokens, state)));
			const sideClose = state.push(`${tokenType}_close`, "git-conflict-side", -1);
			sideClose.block = true;
		};

		pushSide("mine", conflict.mineLabel, conflict.mine);
		if (conflict.base !== undefined) pushSide("base", conflict.baseLabel ?? "", conflict.base);
		pushSide("incoming", conflict.incomingLabel, conflict.incoming);

		const close = state.push("gitConflict_close", "git-conflict", -1);
		close.block = true;

		state.line = nextLine + 1;

		return true;
	}

	md.block.ruler.before("annotations", "git_conflict", block, {
		alt: ["paragraph", "reference", "blockquote", "list"],
	});
}
