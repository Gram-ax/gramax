import "@core/utils/asyncUtils";
import type { Article } from "@core/FileStructue/Article/Article";
import type { ReadonlyCatalog } from "@core/FileStructue/Catalog/ReadonlyCatalog";
import ArticleRelations from "./ArticleRelations";

const unparsed = () =>
	({ isParseStale: () => false, parsedContent: { read: async () => undefined } }) as unknown as Article;

describe("The links of a catalog's articles", () => {
	test("are found for several articles at once, not one round trip after another", async () => {
		const articles = Array.from({ length: 20 }, unparsed);
		let running = 0;
		let most = 0;
		const parse = async () => {
			most = Math.max(most, ++running);
			await new Promise((resolve) => setTimeout(resolve, 1));
			running--;
		};

		const links = await new ArticleRelations().linksOf({} as ReadonlyCatalog, articles, parse);

		expect(links.size).toBe(20);
		expect(most).toBeGreaterThan(1);
	});
});
