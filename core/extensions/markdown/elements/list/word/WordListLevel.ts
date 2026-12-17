type WordListLevel = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;

export const wordNestedListMaxLevel: WordListLevel = 8;

export const nestedListLevel = (addOptions?: { listContinuationLevel?: number }) =>
	Math.min(
		addOptions?.listContinuationLevel === undefined ? 0 : addOptions.listContinuationLevel + 1,
		wordNestedListMaxLevel,
	);
