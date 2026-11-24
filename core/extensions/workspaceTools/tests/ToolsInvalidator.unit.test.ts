import type { Article } from "@core/FileStructue/Article/Article";
import ArticleScopes from "@ext/articleProvider/logic/ArticleScopes";
import type { Workspace } from "@ext/workspace/Workspace";
import ToolsInvalidator, { COALESCE_MS } from "../logic/ToolsInvalidator";
import { TOOLS_SCOPE } from "../model/constants";

const dependent = () => ({ markParseStale: jest.fn() }) as unknown as Article;
const marks = (target: Article) => (target.markParseStale as jest.Mock).mock.calls.length;

const setup = () => {
	const scopes = new ArticleScopes();
	const workspace = { getFileStructure: () => ({ articleScopes: scopes }) } as unknown as Workspace;
	return { scopes, invalidator: new ToolsInvalidator(workspace) };
};

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe("Marking stale what took content from the tools", () => {
	test("one burst of signals marks each article recorded for the tools once, and nothing else", async () => {
		const { scopes, invalidator } = setup();
		const embedsTools = dependent();
		const embedsOther = dependent();
		scopes.addDependent(TOOLS_SCOPE, embedsTools);
		scopes.addDependent("other", embedsOther);

		invalidator.contentChanged();
		invalidator.contentChanged();
		expect(marks(embedsTools)).toBe(0);
		await wait(COALESCE_MS * 2);

		expect(marks(embedsTools)).toBe(1);
		expect(marks(embedsOther)).toBe(0);
	});

	test("settle runs a pending flush at once, and a settle with nothing pending marks nothing", async () => {
		const { scopes, invalidator } = setup();
		const embedsTools = dependent();
		scopes.addDependent(TOOLS_SCOPE, embedsTools);

		await invalidator.settle();
		expect(marks(embedsTools)).toBe(0);

		invalidator.contentChanged();
		await invalidator.settle();
		expect(marks(embedsTools)).toBe(1);

		await wait(COALESCE_MS * 2);
		expect(marks(embedsTools)).toBe(1);
	});
});
