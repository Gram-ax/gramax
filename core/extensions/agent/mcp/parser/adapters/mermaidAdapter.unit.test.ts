import Path from "@core/FileProvider/Path/Path";
import { ItemType } from "@core/FileStructue/Item/ItemType";
import type { ArticleAdapterContext } from "./adapter";
import { MermaidAdapter } from "./mermaidAdapter";

const mermaidAdapter = new MermaidAdapter();

const articleItem = {
	type: ItemType.article,
	props: {},
	ref: { path: new Path("docs/section/article.md") },
};

function createContext(): ArticleAdapterContext {
	return {
		item: articleItem as never,
		catalog: { name: "docs" } as never,
		app: {} as never,
		ctx: {} as never,
		commands: {} as never,
		copiedFiles: [],
		unreferencedFiles: [],
		propsChanged: false,
		embeddingChain: [],
	};
}

describe("mermaidAdapter", () => {
	test("expandToAgentView leaves markdown without mermaid tags unchanged", async () => {
		const source = "# Title\n\nplain text";
		expect(await mermaidAdapter.expandToAgentView(source, createContext())).toBe(source);
	});

	test("expandToAgentView rejects empty-path mermaid tag", async () => {
		await expect(mermaidAdapter.expandToAgentView('<mermaid title="T" />', createContext())).rejects.toThrow(
			"Empty path to mermaid diagram",
		);
	});

	test("applyAgentViewToStorage rejects path outside article directory", async () => {
		await expect(
			mermaidAdapter.applyAgentViewToStorage(
				'<mermaid path="../../../etc/passwd">\ngraph TD\n</mermaid>',
				createContext(),
			),
		).rejects.toThrow("Path resolves outside base path");
	});

	test("normalizeBody replaces literal \\n with <br>", () => {
		expect(MermaidAdapter.normalizeBody('A["a\\nb"]')).toBe('A["a<br>b"]');
	});

	test("normalizeBody trims leading blank lines and keeps indentation", () => {
		expect(MermaidAdapter.normalizeBody("\n\nsequenceDiagram\n    A->>B\n")).toBe("sequenceDiagram\n    A->>B");
	});

	test("a diagram read into the agent view is written back unchanged", async () => {
		const script = "sequenceDiagram\n    A->>B";
		const written: string[] = [];
		const context = {
			...createContext(),
			commands: {
				article: {
					resource: {
						get: {
							params: (_ctx: unknown, query: unknown) => query,
							do: async () => ({ hashItem: { getContent: async () => script } }),
						},
						set: {
							params: (_ctx: unknown, query: { src: string }, body: { data: Buffer }) => ({
								...query,
								...body,
							}),
							do: async ({ src, data }: { src: string; data: Buffer }) => {
								written.push(data.toString("utf-8"));
								return { path: src };
							},
						},
					},
				},
			} as never,
		};

		const agentView = await mermaidAdapter.expandToAgentView('<mermaid path="./x.mermaid" />', context);
		const storage = await mermaidAdapter.applyAgentViewToStorage(agentView, context);

		expect(written).toEqual([script]);
		expect(storage).toBe('<mermaid path="./x.mermaid" />');
	});
});
