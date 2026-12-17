// biome-ignore-all lint/style/useNamingConvention: the test drives private ModulithService members
import { ModulithService } from "./ModulithService";

type Article = { items: { entries: { text: string }[] } };

type Internals = {
	_debounceCommitClient(): void;
	_updateResourceSearchArticlesImpl(
		state: unknown,
		wsPath: string,
		catalog: unknown,
		infos: unknown[],
	): Promise<void>;
};

const MB = 1024 * 1024;

const attachment = (chars: number): Article => ({ items: { entries: [{ text: "а".repeat(chars) }] } });

describe("Attachments sent to the search index", () => {
	test("go a few megabytes of text at a time, one update after another", async () => {
		let inFlight = 0;
		let mostInFlight = 0;
		const sentChars: number[] = [];
		const localClient = {
			getArticlePayloads: async ({ items }: { items: unknown[] }) => ({ articles: items.map(() => []) }),
			update: jest.fn(async ({ articles }: { articles: Article[] }) => {
				mostInFlight = Math.max(mostInFlight, ++inFlight);
				sentChars.push(articles.reduce((sum, article) => sum + article.items.entries[0].text.length, 0));
				await new Promise((resolve) => setTimeout(resolve, 5));
				inFlight--;
			}),
		};
		const sap = {
			parseResourceArticles: async () => ({ searchArticles: [attachment(3 * MB)], unchangedResources: [] }),
		};
		const service = new ModulithService({ localClient, sap } as never) as never as Internals;
		service._debounceCommitClient = () => {};
		const infos = Array.from({ length: 5 }, (_, i) => ({
			article: { logicPath: `catalog/article-${i}` },
			resources: [],
		}));

		await service._updateResourceSearchArticlesImpl({}, "/workspace", { name: "catalog" }, infos);

		expect(mostInFlight).toBe(1);
		expect(sentChars.reduce((sum, chars) => sum + chars, 0)).toBe(15 * MB);
		expect(Math.max(...sentChars)).toBeLessThanOrEqual(6 * MB);
	});
});
