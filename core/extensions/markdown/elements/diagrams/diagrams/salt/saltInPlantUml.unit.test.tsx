import DiagramType from "@core/components/Diagram/DiagramType";
import MarkdownFormatter from "@ext/markdown/core/edit/logic/Formatter/Formatter";
import Parser from "@ext/markdown/core/Parser/Parser";
import DiagramData from "@ext/markdown/elements/diagrams/component/DiagramData";
import { act, render, waitFor } from "@testing-library/react";
import { Editor, type JSONContent, Node } from "@tiptap/core";
import Document from "@tiptap/extension-document";
import Text from "@tiptap/extension-text";
import { NodeSelection } from "prosemirror-state";
import codeBlockToSalt from "./codeBlockToSalt";
import { saltFenceInfo } from "./isSaltSource";
import leaveSalt from "./leaveSalt";

const mockResource: { source: string; load?: (buffer: Buffer) => Promise<void> } = { source: "" };
const mockGetDiagram = jest.fn();

jest.mock("@core-ui/ContextServices/ResourceService/hooks/useGetResource", () => {
	const { useEffect } = jest.requireActual("react");
	return {
		useGetResource: (callback: (buffer: Buffer) => Promise<void>) => {
			mockResource.load = callback;
			useEffect(() => {
				void callback(Buffer.from(mockResource.source));
			}, []);
		},
	};
});
jest.mock("@core/components/Diagram/Diagrams", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: class {
		getDiagram = mockGetDiagram;
	},
}));
jest.mock("@core-ui/ContextServices/PageDataContext", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: { value: { conf: { isReadOnly: true }, language: {}, settings: {} } },
}));
jest.mock("@core-ui/ContextServices/ResourceService/ResourceService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: { value: { getBuffer: () => undefined } },
}));
jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: (key: string) => key,
}));

const read = async (markdown: string): Promise<JSONContent> => await new Parser().editParse(markdown);
const write = async (editTree: JSONContent): Promise<string> => await new MarkdownFormatter().render(editTree);

const CODEX = "@startsalt\n{ [Отмена] | [<b>Сохранить] }\n@endsalt";

beforeAll(() => {
	global.ResizeObserver = class {
		observe() {}
		unobserve() {}
		disconnect() {}
	} as never;
});

describe("Salt written as PlantUML", () => {
	test.each(["plantuml", "plant-uml"])("a %s block with @startsalt is read as a mockup", async (language) => {
		const [node] = (await read(`\`\`\`${language}\n${CODEX}\n\`\`\``)).content;
		expect(node.type).toBe("diagrams");
		expect(node.attrs).toMatchObject({ diagramName: DiagramType.salt, language, content: CODEX });
	});

	test.each([
		"plantuml",
		"plant-uml",
		'plantuml {title="Окно публикации" scale=420px}',
		'plantuml {title="Параметр {name}"}',
		"plantuml {title='Окно' foo=bar}",
	])("a %s block with @startsalt is written back under its own language", async (info) => {
		const markdown = `\`\`\`${info}\n${CODEX}\n\`\`\``;
		expect(await write(await read(markdown))).toBe(markdown);
	});

	test("PlantUML without @startsalt still goes to the diagram service", async () => {
		const [node] = (await read("```plant-uml\n@startuml\nA -> B\n@enduml\n```")).content;
		expect(node.attrs.diagramName).toBe(DiagramType["plant-uml"]);
	});

	test("a renamed mockup is written with its new title and read back as a mockup", async () => {
		const editTree = await read(`\`\`\`plantuml {title=Окно foo=bar}\n${CODEX}\n\`\`\``);
		editTree.content[0].attrs.title = "Параметр {name}";
		const written = await write(editTree);
		expect(written).toContain('```plantuml {title="Параметр {name}" foo=bar}\n');

		const [node] = (await read(written)).content;
		expect(node.attrs).toMatchObject({ diagramName: DiagramType.salt, title: "Параметр {name}" });
	});

	test.each([
		["unchanged", { title: "Окно", scale: 50 }, "plantuml {title='Окно' foo=bar scale=50}"],
		["with a new title", { title: "Новое", scale: 50 }, "plantuml {title=Новое foo=bar scale=50}"],
		["without its title", { scale: 50 }, "plantuml {foo=bar scale=50}"],
	])("the info string of a mockup %s", (_, markup, info) => {
		expect(saltFenceInfo({ language: "plantuml {title='Окно' foo=bar scale=50}", ...markup })).toBe(info);
	});

	test.each(["plantuml:Окно", "plantuml linenums", "plantuml {}", "plantuml {Окно}"])(
		"a %s block keeps its info string and stays a code block",
		async (info) => {
			const markdown = `\`\`\`${info}\n${CODEX}\n\`\`\``;
			const [node] = (await read(markdown)).content;
			expect(node.type).toBe("code_block");
			expect(await write(await read(markdown))).toBe(markdown);
		},
	);

	test("a plantuml block without @startsalt stays a code block", async () => {
		const [node] = (await read("```plantuml\n@startuml\nA -> B\n@enduml\n```")).content;
		expect(node.type).toBe("code_block");
	});

	test("a .puml file with @startsalt is drawn as a mockup without the diagram service", async () => {
		mockResource.source = CODEX;
		const { container } = render(<DiagramData diagramName={DiagramType["plant-uml"]} src="./window.puml" />);
		await waitFor(() => expect(container.querySelector(".salt-button.primary")).not.toBeNull());
		expect(mockGetDiagram).not.toHaveBeenCalled();
	});

	test("a .puml file in a gallery is drawn as a mockup without the diagram service", async () => {
		mockResource.source = CODEX;
		mockGetDiagram.mockClear();
		const { container } = render(
			<div data-gallery-items="">
				<DiagramData diagramName={DiagramType["plant-uml"]} src="./window.puml" />
			</div>,
		);
		await waitFor(() => expect(container.querySelector(".salt-button.primary")).not.toBeNull());
		expect(mockGetDiagram).not.toHaveBeenCalled();
	});

	test("a .puml file that stops being Salt goes back to the diagram service", async () => {
		mockResource.source = CODEX;
		mockGetDiagram.mockResolvedValue("<svg/>");
		const { container } = render(<DiagramData diagramName={DiagramType["plant-uml"]} src="./window.puml" />);
		await waitFor(() => expect(container.querySelector(".salt")).not.toBeNull());

		await act(() => mockResource.load(Buffer.from("@startuml\nA -> B\n@enduml")));
		await waitFor(() => expect(container.querySelector(".salt")).toBeNull());
		expect(mockGetDiagram).toHaveBeenCalledWith(DiagramType["plant-uml"], "@startuml\nA -> B\n@enduml");
	});
});

/** Just the nodes Salt moves between, with the attributes it reads and carries. */
const attrs = (defaults: Record<string, unknown>) => () =>
	Object.fromEntries(Object.entries(defaults).map(([name, value]) => [name, { default: value }]));
const Diagrams = Node.create({
	name: "diagrams",
	group: "block",
	atom: true,
	renderHTML: () => ["div"],
	addAttributes: attrs({
		content: null,
		diagramName: null,
		language: null,
		title: null,
		scale: null,
		float: null,
		comment: { id: null },
	}),
});
const CodeBlock = Node.create({
	name: "code_block",
	group: "block",
	content: "text*",
	code: true,
	renderHTML: () => ["pre", 0],
	addAttributes: attrs({ language: null, comment: { id: null } }),
});

describe("A PlantUML mockup that loses its @startsalt", () => {
	const leave = (mockup: Record<string, unknown>, content: string) => {
		const editor = new Editor({
			extensions: [Document, Text, Diagrams, CodeBlock],
			content: { type: "doc", content: [{ type: "diagrams", attrs: mockup }] },
		});
		editor.view.dispatch(editor.state.tr.setSelection(NodeSelection.create(editor.state.doc, 0)));
		leaveSalt(editor, editor.state.doc.firstChild, content);
		const block = editor.state.doc.firstChild.toJSON();
		editor.destroy();
		return block;
	};

	test("goes back to a plantuml code block with its info string and comment", () => {
		const block = leave(
			{
				diagramName: DiagramType.salt,
				language: "plantuml {title='Окно' foo=bar}",
				title: "Окно",
				comment: { id: "c1" },
			},
			"{ [OK] }",
		);
		expect(block).toEqual({
			type: "code_block",
			attrs: { language: "plantuml {title='Окно' foo=bar}", comment: { id: "c1" } },
			content: [{ type: "text", text: "{ [OK] }" }],
		});
	});

	test("becomes a PlantUML diagram with its title and comment", () => {
		const block = leave(
			{ diagramName: DiagramType.salt, language: "plant-uml {title=Окно}", title: "Окно", comment: { id: "c1" } },
			"@startuml\nA -> B\n@enduml",
		);
		expect(block.type).toBe("diagrams");
		expect(block.attrs).toMatchObject({
			diagramName: DiagramType["plant-uml"],
			language: null,
			title: "Окно",
			comment: { id: "c1" },
			content: "@startuml\nA -> B\n@enduml",
		});
	});
});

describe("A code block for which Salt is picked", () => {
	test("becomes a mockup with its text and comment", () => {
		const editor = new Editor({
			extensions: [Document, Text, Diagrams, CodeBlock],
			content: {
				type: "doc",
				content: [
					{
						type: "code_block",
						attrs: { language: null, comment: { id: "c1" } },
						content: [{ type: "text", text: "{ [OK] }" }],
					},
				],
			},
		});
		codeBlockToSalt(editor, 0, editor.state.doc.firstChild);
		const blocks = editor.state.doc.toJSON().content;
		editor.destroy();

		expect(blocks).toMatchObject([
			{ type: "diagrams", attrs: { diagramName: DiagramType.salt, content: "{ [OK] }", comment: { id: "c1" } } },
		]);
	});
});
