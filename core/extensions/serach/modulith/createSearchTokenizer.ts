import { DefaultSearchTokenizer } from "@ics/article-search/search";
import { Stemmer } from "@ics/article-search-stemmer";

export const createSearchTokenizer = (): DefaultSearchTokenizer => {
	const stemmer = new Stemmer();
	return new DefaultSearchTokenizer({
		processTerm: (word) => {
			const stemmed = stemmer.stemWord(word);
			if (stemmed === word) {
				return [word];
			}

			return [stemmed, word];
		},
	});
};
