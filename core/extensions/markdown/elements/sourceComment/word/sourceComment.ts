import type { WordBlockChild, WordInlineChild } from "@ext/wordExport/options/WordTypes";

// A comment is for the authors of the file: an exported document has no place for it.
export const sourceCommentWordBlockLayout: WordBlockChild = async () => [];

export const sourceCommentWordInlineLayout: WordInlineChild = async () => [];
