import { gapParagraph } from "@ext/markdown/elements/gapParagraph/utils";
import { Schema } from "@tiptap/pm/model";
import { EditorState } from "prosemirror-state";
import type { EditorView } from "prosemirror-view";

const schema = new Schema({
	nodes: {
		doc: { content: "block+" },
		paragraph: { group: "block", content: "text*" },
		text: {},
		"block-property": {
			group: "block",
			content: "block+",
			isolating: true,
			defining: true,
			draggable: true,
		},
		question: {
			group: "block",
			content: "paragraph questionAnswer+",
			isolating: true,
			draggable: true,
		},
		questionAnswer: {
			content: "block+",
			isolating: true,
		},
		scenario: {
			group: "block",
			content: "step+",
			isolating: true,
		},
		step: {
			content: "block+",
			isolating: true,
		},
		image: {
			group: "block",
			atom: true,
			draggable: true,
		},
	},
});

const createMockView = (
	state: EditorState,
	posAtCoordsResult: { pos: number; inside: number } | null,
	nodeDomMap: Map<number, HTMLElement>,
) => {
	let currentState = state;
	const dom = document.createElement("div");
	const view = {
		editable: true,
		dom,
		get state() {
			return currentState;
		},
		posAtCoords: () => posAtCoordsResult,
		nodeDOM: (pos: number) => nodeDomMap.get(pos) ?? null,
		dispatch: (tr: EditorState["tr"]) => {
			currentState = currentState.apply(tr);
		},
	};
	return view as unknown as EditorView;
};

const makeElementWithRect = (top: number, bottom: number) => {
	const el = document.createElement("div");
	el.getBoundingClientRect = () =>
		({
			top,
			bottom,
			left: 0,
			right: 200,
			width: 200,
			height: bottom - top,
			x: 0,
			y: top,
			toJSON: () => {},
		}) as DOMRect;
	return el;
};

describe("gapParagraph handleClick inside block-property", () => {
	test("inserts a paragraph below a question inside block-property when clicking below it", () => {
		const questionNode = schema.nodes.question.create(null, [
			schema.nodes.paragraph.create(null, schema.text("Question")),
			schema.nodes.questionAnswer.create(null, [schema.nodes.paragraph.create(null, schema.text("Answer"))]),
		]);
		const blockPropNode = schema.nodes["block-property"].create(null, [questionNode]);
		const doc = schema.nodes.doc.create(null, [blockPropNode]);

		const plugin = gapParagraph();
		const state = EditorState.create({ doc, plugins: [plugin] });

		const blockPropPos = 0;
		const questionPos = 1;
		const endOfBlockProp = 1 + questionNode.nodeSize;

		const nodeDomMap = new Map<number, HTMLElement>([[questionPos, makeElementWithRect(100, 200)]]);
		const view = createMockView(state, { pos: endOfBlockProp, inside: blockPropPos }, nodeDomMap);

		const event = new MouseEvent("click", { clientX: 50, clientY: 205 });
		const handled = plugin.props.handleClick.call(plugin, view, endOfBlockProp, event);

		expect(handled).toBe(true);
		const updatedBlock = view.state.doc.firstChild;
		expect(updatedBlock.childCount).toBe(2);
		expect(updatedBlock.lastChild.type.name).toBe("paragraph");
		expect(view.state.selection.$head.parent.type.name).toBe("paragraph");
		expect(view.state.selection.$head.node(1).type.name).toBe("block-property");
	});

	test("inserts a paragraph below a scenario inside block-property when clicking below it", () => {
		const scenarioNode = schema.nodes.scenario.create(null, [
			schema.nodes.step.create(null, [schema.nodes.paragraph.create(null, schema.text("Step 1"))]),
		]);
		const blockPropNode = schema.nodes["block-property"].create(null, [scenarioNode]);
		const doc = schema.nodes.doc.create(null, [blockPropNode]);

		const plugin = gapParagraph();
		const state = EditorState.create({ doc, plugins: [plugin] });

		const blockPropPos = 0;
		const scenarioPos = 1;
		const endOfBlockProp = 1 + scenarioNode.nodeSize;

		const nodeDomMap = new Map<number, HTMLElement>([[scenarioPos, makeElementWithRect(100, 220)]]);
		const view = createMockView(state, { pos: endOfBlockProp, inside: blockPropPos }, nodeDomMap);

		const event = new MouseEvent("click", { clientX: 50, clientY: 225 });
		const handled = plugin.props.handleClick.call(plugin, view, endOfBlockProp, event);

		expect(handled).toBe(true);
		const updatedBlock = view.state.doc.firstChild;
		expect(updatedBlock.childCount).toBe(2);
		expect(updatedBlock.lastChild.type.name).toBe("paragraph");
		expect(view.state.selection.$head.node(1).type.name).toBe("block-property");
	});

	test("does not hijack clicks directly inside a selectable atom node", () => {
		const imageNode = schema.nodes.image.create();
		const doc = schema.nodes.doc.create(null, [imageNode]);

		const plugin = gapParagraph();
		const state = EditorState.create({ doc, plugins: [plugin] });

		const imagePos = 0;
		const afterImage = imageNode.nodeSize;
		const nodeDomMap = new Map<number, HTMLElement>([[imagePos, makeElementWithRect(100, 200)]]);
		const view = createMockView(state, { pos: afterImage, inside: imagePos }, nodeDomMap);

		const event = new MouseEvent("click", { clientX: 50, clientY: 195 });
		const handled = plugin.props.handleClick.call(plugin, view, afterImage, event);

		expect(handled).toBe(false);
		expect(view.state.doc.childCount).toBe(1);
	});

	test("ignores clicks at the end of a question where paragraphs are disallowed by schema", () => {
		const answerNode = schema.nodes.questionAnswer.create(null, [
			schema.nodes.paragraph.create(null, schema.text("Answer")),
		]);
		const questionNode = schema.nodes.question.create(null, [
			schema.nodes.paragraph.create(null, schema.text("Question")),
			answerNode,
		]);
		const blockPropNode = schema.nodes["block-property"].create(null, [questionNode]);
		const doc = schema.nodes.doc.create(null, [blockPropNode]);

		const plugin = gapParagraph();
		const state = EditorState.create({ doc, plugins: [plugin] });

		const questionPos = 1;
		const endInsideQuestion = questionPos + questionNode.nodeSize - 1;
		const answerPos = endInsideQuestion - answerNode.nodeSize;
		const nodeDomMap = new Map<number, HTMLElement>([[answerPos, makeElementWithRect(100, 150)]]);
		const view = createMockView(state, { pos: endInsideQuestion, inside: questionPos }, nodeDomMap);

		const event = new MouseEvent("click", { clientX: 50, clientY: 160 });
		expect(() => plugin.props.handleClick.call(plugin, view, endInsideQuestion, event)).not.toThrow();
		expect(plugin.props.handleClick.call(plugin, view, endInsideQuestion, event)).toBe(false);
	});

	test("ignores clicks at the end of a scenario where paragraphs are disallowed by schema", () => {
		const stepNode = schema.nodes.step.create(null, [schema.nodes.paragraph.create(null, schema.text("Step 1"))]);
		const scenarioNode = schema.nodes.scenario.create(null, [stepNode]);
		const blockPropNode = schema.nodes["block-property"].create(null, [scenarioNode]);
		const doc = schema.nodes.doc.create(null, [blockPropNode]);

		const plugin = gapParagraph();
		const state = EditorState.create({ doc, plugins: [plugin] });

		const scenarioPos = 1;
		const endInsideScenario = scenarioPos + scenarioNode.nodeSize - 1;
		const stepPos = endInsideScenario - stepNode.nodeSize;
		const nodeDomMap = new Map<number, HTMLElement>([[stepPos, makeElementWithRect(100, 180)]]);
		const view = createMockView(state, { pos: endInsideScenario, inside: scenarioPos }, nodeDomMap);

		const event = new MouseEvent("click", { clientX: 50, clientY: 190 });
		expect(() => plugin.props.handleClick.call(plugin, view, endInsideScenario, event)).not.toThrow();
		expect(plugin.props.handleClick.call(plugin, view, endInsideScenario, event)).toBe(false);
	});
});
