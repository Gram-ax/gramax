import DiagramType from "@core/components/Diagram/DiagramType";
import { getCodeBlock } from "@ext/markdown/elements/codeBlockLowlight/word";
import parseSaltFlow from "@ext/markdown/elements/diagrams/diagrams/salt/parseSaltFlow";
import type { WordBlockChild } from "@ext/wordExport/options/WordTypes";
import { bpmnWordLayout } from "../diagrams/bpmn/word/bpmn";
import { mermaidWordLayout } from "../diagrams/mermaid/word/mermaid";
import { plantUMLWordLayout } from "../diagrams/plantUml/word/plantUml";

/**
 * A Word document cannot hold the mockup's HTML, so it gets the source, as Mermaid does where it cannot be drawn. A
 * flow of screens is PlantUML the diagram service draws: a picture, as any PlantUML diagram.
 */
const saltWordLayout: WordBlockChild = async (props) => {
	const node = "attributes" in props.tag ? props.tag.attributes : props.tag.attrs;
	if (parseSaltFlow(node.content)) return await plantUMLWordLayout(props);
	return getCodeBlock(node.content ?? "", undefined, props.addOptions);
};

const DIAGRAMS_LAYOUTS = {
	[DiagramType.mermaid]: mermaidWordLayout,
	[DiagramType["plant-uml"]]: plantUMLWordLayout,
	[DiagramType.bpmn]: bpmnWordLayout,
	[DiagramType.salt]: saltWordLayout,
};

export const diagramsWordLayout: WordBlockChild = async ({ tag, wordRenderContext, ...props }) => {
	const node = "attributes" in tag ? tag.attributes : tag.attrs;
	const layout = DIAGRAMS_LAYOUTS[node.diagramName as DiagramType];
	if (!layout) return [];
	return await layout({ ...props, tag, wordRenderContext });
};
