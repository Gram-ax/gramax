import DiagramType from "@core/components/Diagram/DiagramType";
import Path from "@core/FileProvider/Path/Path";
import ResourceExtensions from "@core/Resource/ResourceExtensions";
import ModalToOpen from "@core-ui/ContextServices/ModalToOpenService/model/ModalsToOpen";
import resolveResourceTypeByExtension from "@ext/git/actions/Publish/logic/utils/resolveResourceTypeByExtension";
import getFormatterType from "@ext/markdown/core/edit/logic/Formatter/Formatters/typeFormats/getFormatterType";
import { Syntax } from "@ext/markdown/core/edit/logic/Formatter/Formatters/typeFormats/model/Syntax";
import { getSchema } from "@ext/markdown/core/edit/logic/Prosemirror/schema";
import { getTokens } from "@ext/markdown/core/edit/logic/Prosemirror/tokens";
import getTagElementRenderModels from "@ext/markdown/core/render/logic/getRenderElements/getTagElementRenderModels";
import { fence } from "@ext/markdown/elements/codeBlockLowlight/render/model/codeBlock";
import DIAGRAM_DESCRIPTORS, {
	getDiagramDescriptor,
	getDiagramTypeByExtension,
} from "@ext/markdown/elements/diagrams/logic/diagramDescriptors";
import isFenceDiagramLang from "@ext/markdown/elements/diagrams/logic/isFenceDiagramLang";
import diagramsNodeTransformer from "@ext/markdown/elements/diagrams/logic/transformer/diagramsNodeTransformer";

describe("BPMN element is registered in every pipe that carries a diagram", () => {
	test("the editor schema has a bpmn node", () => {
		expect(getSchema().nodes.bpmn).toBeDefined();
	});

	test("markdown parsing has a bpmn token", () => {
		expect(getTokens().bpmn).toBeDefined();
	});

	test("article rendering has a bpmn tag model, next to the types that already had one", () => {
		const models = getTagElementRenderModels({} as never);

		expect(models.mermaid).toBeDefined();
		expect(models.bpmn).toBeDefined();
	});

	test("bpmn survives saving in both syntaxes that support elements", () => {
		expect(getFormatterType(Syntax.xml).supportedElements).toContain("bpmn");
		expect(getFormatterType(Syntax.legacy).supportedElements).toContain("bpmn");
	});
});

describe("Every diagram type carries a descriptor", () => {
	test("a descriptor exists for each type", () => {
		for (const type of Object.values(DiagramType)) {
			expect(DIAGRAM_DESCRIPTORS[type]).toBeDefined();
		}
	});

	test("extensions are distinct, so two types never claim one file", () => {
		const extensions = Object.values(DIAGRAM_DESCRIPTORS).map((d) => d.extension);
		expect(new Set(extensions).size).toBe(extensions.length);
	});

	test("bpmn is stored as a .bpmn resource", () => {
		expect(getDiagramDescriptor(DiagramType.bpmn).extension).toBe("bpmn");
	});
});

describe("BPMN is stored only as a file, never inside the article text", () => {
	test("mermaid and plant-uml stay writable as a code block", () => {
		expect(isFenceDiagramLang("mermaid")).toBe(true);
		expect(isFenceDiagramLang("plant-uml")).toBe(true);
	});

	test("bpmn is not writable as a code block", () => {
		expect(isFenceDiagramLang("bpmn")).toBe(false);
	});

	test("an unknown language is not a diagram", () => {
		expect(isFenceDiagramLang("typescript")).toBe(false);
		expect(isFenceDiagramLang("")).toBe(false);
	});

	test("a bpmn code block is left as a code block", async () => {
		const node = { type: "code_block", attrs: { language: "bpmn" }, content: [{ text: "<bpmn:definitions/>" }] };

		expect(diagramsNodeTransformer(node as never, null, null)).toBeNull();
	});

	test("reading an article leaves a bpmn code block as a code block too", async () => {
		const tag = fence.transform(
			{ attributes: { language: "bpmn", content: "<bpmn:definitions/>" } } as never,
			null,
		);

		expect(tag).toMatchObject({ name: "Fence" });
	});

	test("reading an article still turns a mermaid code block into a diagram", async () => {
		const tag = fence.transform({ attributes: { language: "mermaid", content: "graph TD" } } as never, null);

		expect(tag).toMatchObject({ name: DiagramType.mermaid, attributes: { content: "graph TD" } });
	});

	test("a mermaid code block still becomes a diagram", async () => {
		const node = { type: "code_block", attrs: { language: "mermaid" }, content: [{ text: "graph TD" }] };

		const result = await diagramsNodeTransformer(node as never, null, null);

		expect(result?.value).toMatchObject({
			type: "diagrams",
			attrs: { diagramName: DiagramType.mermaid, content: "graph TD" },
		});
	});
});

describe("A bpmn node points at its file", () => {
	test("the node carries the diagram type the exports dispatch on", async () => {
		const node = { type: "bpmn", attrs: { src: "./process.bpmn", width: "620px", height: "120px" } };

		const result = await diagramsNodeTransformer(node as never, null, null);

		expect(result?.value).toMatchObject({
			type: "diagrams",
			attrs: { src: "./process.bpmn", diagramName: DiagramType.bpmn },
		});
	});
});

describe("A dropped diagram file becomes a diagram", () => {
	test("a file extension resolves to its diagram type", () => {
		expect(getDiagramTypeByExtension("bpmn")).toBe(DiagramType.bpmn);
		expect(getDiagramTypeByExtension(".mermaid")).toBe(DiagramType.mermaid);
		expect(getDiagramTypeByExtension("PUML")).toBe(DiagramType["plant-uml"]);
	});

	test("an unrelated file is not a diagram", () => {
		expect(getDiagramTypeByExtension("pdf")).toBeNull();
		expect(getDiagramTypeByExtension("")).toBeNull();
	});

	test("a file without an extension is not a diagram — `Path.extension` gives null there", () => {
		expect(new Path("README").extension).toBeNull();
		expect(getDiagramTypeByExtension(new Path("README").extension)).toBeNull();
	});

	test("the dropped name splits into the resource name and its type", () => {
		expect(new Path("v1.2.process.bpmn").name).toBe("v1.2.process");
		expect(getDiagramTypeByExtension(new Path("v1.2.process.bpmn").extension)).toBe(DiagramType.bpmn);
	});
});

describe("Each diagram type opens its own editor", () => {
	test("text-editable types open the code editor", () => {
		expect(getDiagramDescriptor(DiagramType.mermaid).editorModal).toBe(ModalToOpen.DiagramEditor);
		expect(getDiagramDescriptor(DiagramType["plant-uml"]).editorModal).toBe(ModalToOpen.DiagramEditor);
	});

	test("bpmn opens the modeller, not the code editor", () => {
		expect(getDiagramDescriptor(DiagramType.bpmn).editorModal).toBe(ModalToOpen.BpmnEditor);
	});
});

describe("A .bpmn file is classified as a diagram wherever files are sorted by extension", () => {
	test("a changed .bpmn file in the publish panel is shown as a diagram, not as an unknown blob", () => {
		expect(resolveResourceTypeByExtension("bpmn")).toBe("diagram");
		expect(resolveResourceTypeByExtension("puml")).toBe("diagram");
		expect(resolveResourceTypeByExtension("pdf")).toBe("unknown");
	});

	test("a broken link to a .bpmn file is reported among diagrams", () => {
		expect(ResourceExtensions.diagrams).toContain("bpmn");
	});
});

describe("A code block language names a diagram only by its own key", () => {
	test("names inherited from Object.prototype are not diagrams and do not crash the fence", () => {
		for (const lang of ["toString", "constructor", "valueOf", "hasOwnProperty", "__proto__"]) {
			expect(isFenceDiagramLang(lang)).toBe(false);
		}
	});
});
