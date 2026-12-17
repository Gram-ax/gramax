import { initBackendModules } from "@app/resolveModule/backend";
import Path from "@core/FileProvider/Path/Path";
import { ItemType } from "@core/FileStructue/Item/ItemType";
import { MCP_PROMPT_MAP } from "../../../prompts/mcpPromptMap";
import type { ArticleAdapterContext } from "./adapter";
import { DrawioAdapter } from "./drawioAdapter";

const drawioAdapter = new DrawioAdapter();

const DIAGRAM = `<mxGraphModel><root><mxCell id="0" /><mxCell id="1" parent="0" />
<mxCell id="a" value="Шлюз" parent="1" vertex="1" />
<mxCell id="b" value="Биллинг" parent="1" vertex="1" />
<mxCell id="e" value="запрос" parent="1" source="a" target="b" edge="1" />
</root></mxGraphModel>`;

function createContext(files: Record<string, string>): ArticleAdapterContext {
	return {
		item: { type: ItemType.article, props: {}, ref: { path: new Path("docs/section/article.md") } } as never,
		catalog: { name: "docs" } as never,
		app: {} as never,
		ctx: {} as never,
		commands: {
			article: {
				resource: {
					get: {
						params: (_ctx: unknown, query: unknown) => query,
						do: async ({ src }: { src: string }) =>
							src in files ? { hashItem: { getContent: async () => files[src] } } : undefined,
					},
				},
			},
		} as never,
		copiedFiles: [],
		unreferencedFiles: [],
		propsChanged: false,
		embeddingChain: [],
	};
}

beforeAll(async () => {
	await initBackendModules();
});

describe("drawioAdapter", () => {
	test("expands a diagram into its description", async () => {
		const context = createContext({ "./a.svg": DIAGRAM });

		const result = await drawioAdapter.expandToAgentView('<drawio path="./a.svg" title="Платежи" />', context);
		expect(result).toContain('<drawio path="./a.svg" title="Платежи">\ndrawio {');
		expect(result).toContain('"format":"drawio"');
		expect(result).toContain('"source":"a","target":"b"');
		expect(result).toContain('"raw":"запрос","text":"запрос"');
		expect(result).toMatch(/\n<\/drawio>$/);
	});

	test("leaves the tag as is when the diagram file is missing", async () => {
		const source = 'Текст\n\n<drawio path="./gone.svg" />';

		expect(await drawioAdapter.expandToAgentView(source, createContext({}))).toBe(source);
	});

	test("leaves the tag as is when the diagram file is broken", async () => {
		const source = 'Текст\n\n<drawio path="./broken.svg" />';
		const context = createContext({ "./broken.svg": '<svg content="not base64!" />' });

		expect(await drawioAdapter.expandToAgentView(source, context)).toBe(source);
		expect(await drawioAdapter.applyAgentViewToStorage(source, context)).toBe(source);
	});

	test("writes an unchanged diagram back as the original tag", async () => {
		const context = createContext({ "./a.svg": DIAGRAM });
		const agentView = await drawioAdapter.expandToAgentView(
			'Текст\n\n<drawio path="./a.svg" title="Платежи" />',
			context,
		);

		expect(await drawioAdapter.applyAgentViewToStorage(`Новый текст${agentView.slice(5)}`, context)).toBe(
			'Новый текст\n\n<drawio path="./a.svg" title="Платежи" />',
		);
	});

	test("refuses to create a diagram", async () => {
		await expect(
			drawioAdapter.applyAgentViewToStorage('<drawio>\nblock n1 "Новый"\n</drawio>', createContext({})),
		).rejects.toThrow(MCP_PROMPT_MAP.drawio.readOnly);
	});

	test("keeps a diagram inserted by a self-closing tag", async () => {
		const source = '<drawio path="./a.svg" />\n\nТекст\n\n<drawio path="./b.svg" />';

		expect(await drawioAdapter.applyAgentViewToStorage(source, createContext({}))).toBe(source);
	});
});
