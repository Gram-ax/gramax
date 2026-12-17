import type NodeTransformerFunc from "@ext/markdown/core/edit/logic/Prosemirror/NodeTransformerFunc";
import { getSchema } from "@ext/markdown/core/edit/logic/Prosemirror/schema";
import type TokenTransformerFunc from "@ext/markdown/core/edit/logic/Prosemirror/TokenTransformerFunc";
import { Transformer } from "@ext/markdown/core/edit/logic/Prosemirror/transformer";
import type PrivateParserContext from "@ext/markdown/core/Parser/ParserContext/PrivateParserContext";
import { SchemaType } from "@ext/markdown/core/render/logic/Markdoc";
import type { JSONContent } from "@tiptap/core";

const context = undefined as PrivateParserContext;

const createTransformer = (
	nodeTransformers: NodeTransformerFunc[] = [],
	tokenTransformers: TokenTransformerFunc[] = [],
) => new Transformer({}, nodeTransformers, tokenTransformers, context, getSchema());

describe("ProseMirror Transformer", () => {
	describe("transformToken", () => {
		test("creates an empty paragraph for an empty token list", () => {
			const transformer = createTransformer();

			expect(transformer.transformToken([])).toEqual([
				{ type: "paragraph_open", tag: "p" },
				{ type: "paragraph_close", tag: "p" },
			]);
		});

		test("runs custom transformers on both passes for unchanged simple tokens", () => {
			const calls: string[] = [];
			const customTransformer: TokenTransformerFunc = ({ token }) => {
				calls.push(token.type);
			};
			const transformer = createTransformer([], [customTransformer]);

			const result = transformer.transformToken([{ type: "text", content: "text" }]);

			expect(result).toEqual([{ type: "text", content: "text" }]);
			expect(calls).toEqual(["text", "text"]);
		});

		test("lets custom transformers observe neighbors changed by the first pass", () => {
			const customTransformer: TokenTransformerFunc = ({ token, previous }) => {
				if (token.type === "source") return { type: "generated" };
				if (token.type === "target" && previous?.type === "generated") return { type: "final" };
			};
			const transformer = createTransformer([], [customTransformer]);

			expect(transformer.transformToken([{ type: "source" }, { type: "target" }])).toEqual([
				{ type: "generated" },
				{ type: "final" },
			]);
		});

		test("runs the second pass for tokens produced by the first pass", () => {
			const customTransformer: TokenTransformerFunc = ({ token }) => {
				if (token.type === "source") return { type: "generated" };
				if (token.type === "generated") return { type: "final" };
			};
			const transformer = createTransformer([], [customTransformer]);

			expect(transformer.transformToken([{ type: "source" }])).toEqual([{ type: "final" }]);
		});

		test("transforms nested children and passes their parent", () => {
			const parents: Array<string | undefined> = [];
			const customTransformer: TokenTransformerFunc = ({ token, parent }) => {
				if (token.type === "child") parents.push(parent?.type);
			};
			const transformer = createTransformer([], [customTransformer]);

			transformer.transformToken([{ type: "inline", children: [{ type: "child" }] }]);

			expect(parents).toEqual(["inline", "inline"]);
		});

		test("does not accumulate built-in transformers between calls", () => {
			const customTransformer = jest.fn<ReturnType<TokenTransformerFunc>, Parameters<TokenTransformerFunc>>();
			const transformer = createTransformer([], [customTransformer]);
			const tokens = [{ type: "text", content: "text" }];

			const first = transformer.transformToken(structuredClone(tokens));
			const callsAfterFirstRun = customTransformer.mock.calls.length;
			const second = transformer.transformToken(structuredClone(tokens));

			expect(second).toEqual(first);
			expect(customTransformer.mock.calls.length).toBe(callsAfterFirstRun * 2);
		});

		test("does not mutate the provided custom transformer list", () => {
			const customTransformer: TokenTransformerFunc = () => undefined;
			const customTransformers = [customTransformer];
			const transformer = createTransformer([], customTransformers);

			transformer.transformToken([{ type: "text", content: "text" }]);

			expect(customTransformers).toEqual([customTransformer]);
		});

		test("converts variables and annotations to their own nodes, a top-level annotation in a paragraph", () => {
			const transformer = createTransformer();

			const result = transformer.transformToken([
				{ type: "variable", info: "$product.name" },
				{ type: "annotation", info: "#anchor" },
			]);

			expect(result).toEqual([
				{ type: "variable", tag: "variable", attrs: { name: "$product.name" } },
				{ type: "paragraph_open", tag: "p" },
				{
					type: "inline",
					tag: "",
					children: [{ type: "annotation", tag: "annotation", attrs: { info: "#anchor" } }],
					content: "",
				},
				{ type: "paragraph_close", tag: "p" },
			]);
		});

		test("turns a Markdoc component tag into its node, in a paragraph when it stands alone", () => {
			const transformer = createTransformer();

			const result = transformer.transformToken([
				{ type: "tag", meta: { tag: "kbd", attributes: [{ name: "text", value: "Esc" }] } },
			]);

			expect(result).toEqual([
				{ type: "paragraph_open", tag: "p" },
				{
					type: "inline",
					tag: "",
					children: [{ type: "kbd", tag: "kbd", attrs: { text: "Esc" } }],
					content: "",
				},
				{ type: "paragraph_close", tag: "p" },
			]);
		});

		test("keeps a known Markdoc tag without an editor node as markup", () => {
			const transformer = new Transformer({ custom: { type: SchemaType.inline } }, [], [], context, getSchema());

			const [, inline] = transformer.transformToken([{ type: "tag", meta: { tag: "custom" } }]) as {
				children?: unknown[];
			}[];

			expect(inline.children).toEqual([
				{ type: "markup", tag: "markup", attrs: { tag: "custom", attributes: {}, part: "self" } },
			]);
		});

		test("refuses a tag Markdoc does not know", () => {
			const transformer = createTransformer();

			expect(() => transformer.transformToken([{ type: "tag", meta: { tag: "custom" } }])).toThrow(
				'Markdoc tag "custom" has no editor node',
			);
		});
	});

	describe("transformTree", () => {
		test("walks children bottom-up and provides sibling and count arguments", async () => {
			const calls: Array<{
				type: string;
				previous?: string;
				next?: string;
				count?: number;
			}> = [];
			const nodeTransformer: NodeTransformerFunc = (node, previous, next, _context, count) => {
				calls.push({ type: node.type, previous: previous?.type, next: next?.type, count });
				return { isSet: false, value: node };
			};
			const transformer = createTransformer([nodeTransformer]);
			const tree: JSONContent = {
				type: "doc",
				content: [{ type: "first" }, { type: "second", content: [{ type: "nested" }] }],
			};

			await transformer.transformTree(tree, null, null, 0);

			expect(calls).toEqual([
				{ type: "first", previous: undefined, next: "second", count: 1 },
				{ type: "nested", previous: undefined, next: undefined, count: 3 },
				{ type: "second", previous: "first", next: undefined, count: 2 },
				{ type: "doc", previous: undefined, next: undefined, count: 0 },
			]);
		});

		test("stops after the first transformer that sets a value", async () => {
			const firstFn: NodeTransformerFunc = (node) => ({ isSet: true, value: { ...node, type: "changed" } });
			const secondFn = jest.fn<ReturnType<NodeTransformerFunc>, Parameters<NodeTransformerFunc>>();
			const transformer = createTransformer([firstFn, secondFn]);

			const result = await transformer.transformTree({ type: "paragraph" }, null, null, 0);

			expect(result).toEqual({ type: "changed" });
			expect(secondFn).not.toHaveBeenCalled();
		});

		test("flattens replacement arrays and removes empty child results", async () => {
			const nodeTransformer: NodeTransformerFunc = (node) => {
				if (node.type === "expand")
					return { isSet: true, value: [{ type: "first" }, { type: "second" }] as unknown as JSONContent };
				if (node.type === "remove") return { isSet: true, value: null };
				return { isSet: false, value: node };
			};
			const transformer = createTransformer([nodeTransformer]);

			const result = await transformer.transformTree(
				{ type: "doc", content: [{ type: "expand" }, { type: "remove" }] },
				null,
				null,
				0,
			);

			expect(result.content).toEqual([{ type: "first" }, { type: "second" }]);
		});
	});
});
