/** The bytes `preParse` was handed, carried beside the rewritten ones the tokenizer reads. */
export type SourceBeforeRewrite = { original: string; rewritten: string };

export type TokenizerEnv = { sourceBeforeRewrite?: SourceBeforeRewrite };

export const tokenizerEnv = (source?: SourceBeforeRewrite): TokenizerEnv =>
	source ? { sourceBeforeRewrite: source } : {};

/** The same lines as the rule is reading, as they were written before `preParse` rewrote them. */
export const linesBeforeRewrite = (env: TokenizerEnv, src: string, from: number, to: number) => {
	const source = env?.sourceBeforeRewrite;
	// A nested parse of a fragment is handed the same env, and its lines are not the document's.
	if (!source || source.rewritten !== src) return;

	const lines = source.original.split("\n");
	if (to >= lines.length) return;
	return lines.slice(from, to + 1).join("\n");
};
